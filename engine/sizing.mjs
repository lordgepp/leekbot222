// Paper-only ZEC isolated-margin research. No state shared with trading accounts.
import {plan} from '../worker/index.js'
import {spec,liquidation} from './forward.mjs'
export const targetDD=.25
export function grid(m,live=false){
 const bp=100*m.marginPct
 const list=live?[10,20,30,40,50,60,70,80,90,100,125,150,175,200,250,300,350,400,450,500].filter(v=>v<=bp):Array.from({length:Math.round((bp-10)/5)+1},(_,i)=>10+i*5)
 return [...new Set([...list,bp/2,bp])].sort((a,b)=>a-b)
}
export function account(m,bp,adaptive){
 return {mode:m.name,bp,adaptive,cash:2000,peak:2000,dd:0,closedPeak:2000,closedDD:0,
  n:0,wins:0,run:0,worst:0,liq:0,skips:0,excluded:0,half:0}
}
export function sizePlan(r,m,q,d){
 const scale=r.adaptive&&(r.run>=2||r.cash<=.9*r.closedPeak) ? .5 : 1
 const p=plan({d,arm:'P',full3R:true},q,0,{...m,marginPct:r.bp*scale/100,balance:r.cash})
 if(!p||p.margin>r.cash)return null
 const tier=spec.tiers.find(([n])=>Math.round(p.size*100)<=n)
 if(!tier||tier[2]<50)return null
 const pos={d,e:p.e,n:p.size,mmr:tier[1],margin:p.margin,fees:p.fees,risk:p.plannedLoss,funding:0,scale}
 if(breached(pos,q.mark)||d*((d>0?q.bid:q.ask)-p.stop)<=0)return null
 return pos
}
export function breached(p,mark){
 return liquidation(p.n,p.e,p.d,mark,p.margin-p.fees,p.funding,p.mmr)
}
export function net(p,price,slip=.0004){
 const fill=price*(1-p.d*slip)
 return p.n*((fill-p.e)*p.d-.0005*fill)-p.fees+p.funding
}
export function measure(r,eq){
 r.peak=Math.max(r.peak,eq);r.dd=Math.max(r.dd,1-eq/r.peak)
}
export function settle(r,p,value,why){
 r.cash+=value;r.closedPeak=Math.max(r.closedPeak,r.cash);r.closedDD=Math.max(r.closedDD,1-r.cash/r.closedPeak)
 measure(r,r.cash)
 r.n++;r.wins+=+(value>0);r.liq+=+(why==='Liquidation');r.half+=+(p.scale<1)
 r.run=value<0?r.run+1:0;r.worst=Math.max(r.worst,r.run)
}
export function sizingLab(modes,t){
 return {started:t,errors:0,rows:modes.flatMap(m=>grid(m,true).flatMap(bp=>[false,true].map(a=>account(m,bp,a))))}
}
export function sizeTick(v,modes,packet,t,signal,reason,emit){
 if(t<=v.checked)return
 v.checked=t
 const q=packet.quote,vol=signal?.atr/q.last,pace=signal?.pace
 v.wait=reason||(!signal?.d||!(pace>=1)?'Waiting for G':!(packet.nextFunding>t)?'Funding unavailable':
  !(vol>0&&vol<.01)?'15m ATR unavailable or ≥1%':pace>=1.5&&pace<3?'1.5–3× pace excluded':'Eligible')
 const events=[]
 for(const r of v.rows){
  let p=r.p
  if(!p){
   if(v.wait!=='Eligible'||r.lastQuote>=q.ts)continue
   r.lastQuote=q.ts
   p=sizePlan(r,modes.find(m=>m.name===r.mode),q,signal.d)
   if(!p){r.skips++;continue}
   r.p=p
   Object.assign(p,{opened:t,last:t,next:packet.nextFunding,vol,pace})
   events.push([r.mode,r.bp,r.adaptive,'open',p.e,p.n,p.margin,p.scale])
  }else{
   const rates=(packet.settlements||[]).filter(x=>x.at>p.last&&x.at<=t)
   if(t-p.last>18000||p.next<=t&&!rates.some(x=>x.at===p.next)||rates.some(x=>!Number.isFinite(x.rate)))p.gap=true
   if(packet.nextFunding>t)p.next=packet.nextFunding
   for(const x of rates)if(Number.isFinite(x.rate))p.funding-=p.d*p.n*q.mark*x.rate
   p.last=t
  }
  const value=net(p,p.d>0?q.bid:q.ask)
  const why=breached(p,q.mark)?'Liquidation':value<=-p.risk?'Stop':value>=3*p.risk?'Target':null
  p.live=Math.max(-p.margin,value)
  if(!p.gap)measure(r,r.cash+p.live)
  if(!why)continue
  const amount=why==='Liquidation'?-p.margin:p.live
  if(p.gap)r.excluded++
  else settle(r,p,amount,why)
  events.push([r.mode,r.bp,r.adaptive,why,p.opened,p.gap?null:amount,p.funding,r.cash])
  delete r.p;r.lastQuote=q.ts
 }
 if(events.length)emit({t,events})
}
