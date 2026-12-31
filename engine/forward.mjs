// Forward-only paired observations. These studies never call entry gates or set account balances.
import {plan,execute} from '../worker/index.js'
const fee=.0005,slip=.0004
export const spec={asOf:'2026-12-31',instrument:'ZEC-USDT-SWAP',source:'OKX /api/v5/public/instruments and /position-tiers · cross and isolated',tick:.01,unit:.01,tiers:[[21250,.004,75],[42500,.01,50],[85000,.015,40]]}
export const waits=[30,60,180,300,900]
const methods=['ET1 0.10%','ET2 0.25%','ET3 0.50%','ET4 ¼ ATR','ET4 ½ ATR','ET4 ¾ ATR','ET5 Retest','ET6 VWAP','ET7 Flow','ET8 Sweep','ET9 Adaptive']
const trails=['25pp','50pp','75pp','100pp','ATR','Milestones','Structure','Momentum','Adaptive runner','Uncapped']
export function bookPrice(depth,t,d,qty,scale=1){
 if(!Number.isFinite(depth?.ts)||Math.abs(depth.ts-t)>2500||!(qty>0))return null
 let cost=0,left=qty
 for(const [px,n] of (d>0?depth.asks:depth.bids)||[]){
  if(!(px>0&&n>0))continue
  const take=Math.min(left,Math.floor(n*scale)*spec.unit)
  cost+=take*px;left-=take
  if(left<1e-8)return cost/qty
 }
 return null
}
const px=(q,d)=>d>0?q.ask:q.bid
function available(q,b,t,d,n,scale=1){
 const v=bookPrice(b,t,d,n,scale)
 if(v==null||Math.abs(q.ts-t)>3000)return null
 return d>0?Math.max(q.ask,v):Math.min(q.bid,v)
}
function cut(q,d,value){return {...q,[d>0?'ask':'bid']:value}}
const perf=(a,n)=>{a.n++;a.net+=n;a.wins+=+(n>0);a.positive+=Math.max(0,n);a.negative+=Math.max(0,-n);a.peak=Math.max(a.peak,a.net);a.dd=Math.max(a.dd,a.peak-a.net)}
const bucket=(o,k)=>o[k]??={n:0,net:0,wins:0,peak:0,dd:0,positive:0,negative:0,miss:0,avoid:0,opps:0,delay:0,improve:0,liq:0,unknown:0,fees:0,funding:0,slip:0,stops:0,mae:0,mfe:0,pre:0,green:0,profitable:0}
function summary(p){
 return {net:p.net,fees:p.fees,funding:p.funding,exit:p.exit,why:p.why,mae:p.mae,mfe:p.mfe,green:p.green,filled:p.size}
}
function fill(job,row,q,b,t,mode,scale=1,extra=0){
 const d=job.d,args={d,arm:'P',full3R:job.full3R,stop:px(q,d)*(1-d*.004)},limits={...mode,balance:job.capital}
 const size=plan(args,q,Infinity,limits)?.size
 if(!size||!b||Math.abs(t-q.ts)>3000||Math.abs(t-q.mt)>3000)return false
 const seen=(d>0?b.asks:b.bids)?.reduce((n,x)=>n+Math.floor(+x[1]*scale),0)
 const lots=mode.name==='Core'?4:1
 const qty=Math.min(size,Math.floor(seen/lots)*lots/100)
 if(!(qty>0))return false
 const value=available(q,b,t,d,qty,scale)
 if(value==null)return false
 const entry=cut(q,d,value*(1+d*extra))
 if(qty<size){
  row.requested=size;row.partialFill=qty
  limits.fixedMargin=(qty+1e-9)*px(entry,d)*(1+d*slip)/50
 }
 let p=plan(args,entry,Infinity,limits)
 // Partial executable size is limited to observed whole lots. Never infer deeper levels.
 if(p&&p.size>qty)return false
 if(!p||p.margin+p.reserve+p.fees>limits.balance||available(q,b,t,d,p.size,scale)==null||(q.mark-p.stop)*d<=0)return false
 Object.assign(p,{fills:[],opened:t,initialStop:p.stop,funding:0,mae:0,mfe:0})
 Object.assign(row,{p,quoteAt:q.ts,entered:t,delay:t-job.t,entry:p.e,improve:d*(job.e-p.e)/job.e,pre:job.adverse,scale,extra})
 return true
}
function update(row,q,b,t,rates){
 const p=row.p,d=p.d
 for(const r of rates)p.funding-=d*p.left*q.mark*r.rate
 const price=available(q,b,t,-d,p.left,row.scale)
 if(price==null){row.unknown=true;delete row.p;return}
 const close=price*(1-d*row.extra),move=d*(close-p.e)/p.e
 p.mae=Math.min(p.mae,move);p.mfe=Math.max(p.mfe,move)
 if(p.green==null&&p.gross-p.fees+p.funding+p.left*((close*(1-d*slip)-p.e)*d-fee*close*(1-d*slip))>0)p.green=t-p.opened
 const s={position:p,limits:{},trades:[],log:[],balance:p.entryBalance}
 execute(s,cut(q,-d,close),t,null)
 if(!s.position){row.result=summary(s.trades[0]);row.result.fill=s.trades[0].fill;row.result.slip=p.e*p.size*slip/(1+p.d*slip)+p.fills.reduce((a,x)=>a+x.fill*x.qty*slip/(1-p.d*slip),0);delete row.p}
}
export function liquidation(n,e,d,mark,collateral,funding,mmr){
 return collateral+funding+n*d*(mark-e)<=n*mark*(mmr+fee)
}
function leverage(job,p,q,b,t){
 for(const leverage of [10,20,25,35,50])for(const basis of ['margin','notional','risk'])for(const model of ['isolated','cross','stop']){
  const name=[basis,leverage+'×',model].join(' ')
  const desired=basis==='margin'?p.margin*leverage/p.e:basis==='risk'?p.plannedLoss/(p.e*Math.min(p.netStop/leverage,1/leverage-.004-fee)):p.size
  const n=Math.floor(desired*100+1e-7)/100,tier=spec.tiers.find(x=>n*100<=x[0])
  const value=available(q,b,t,p.d,n)
  if(!tier||leverage>tier[2]||!n||value==null){job.models[name]={unknown:true};continue}
  const e=value*(1+p.d*slip),margin=e*n/leverage
  if(margin+e*n*fee>job.capital){job.models[name]={unknown:true};continue}
  const budget=basis==='risk'?p.plannedLoss:margin*p.netStop
  job.models[name]={n,e,model,mmr:tier[1],leverage,margin,collateral:model==='cross'?Math.min(job.capital-e*n*fee,2*margin):margin,
   funding:0,fees:e*n*fee,slip:n*Math.abs(e-px(q,p.d)),budget,goal:budget*3}
 }
}
function runModel(r,j,q,b,t,rates){
 if(r.unknown||r.result)return
 const d=j.d
 for(const f of rates)r.funding-=d*r.n*q.mark*f.rate
 const liq=r.model!=='stop'&&liquidation(r.n,r.e,d,q.mark,r.collateral,r.funding,r.mmr)
 const price=available(q,b,t,-d,r.n)
 if(price==null){r.unknown=true;r.liq=liq;return}
 const fill=price*(1-d*slip),fees=r.fees+fill*r.n*fee,net=r.n*d*(fill-r.e)-fees+r.funding
 if(liq||net<=-r.budget||net>=r.goal||t-j.t>=86400000)
  r.result={net,fees,funding:r.funding,slip:r.slip+r.n*Math.abs(fill-px(q,-d)),exit:t,why:liq?'Liquidation':net<=-r.budget?'Stop':net>=r.goal?'Target':'24h'}
}
export function begin(v,p,m,t,q,b,presets){
 if(v.jobs.length>=16){v.overflow++;return}
 const j={id:p.id,full3R:!!p.full3R,originalQuote:q,originalEntry:p.e,t,last:t,d:p.d,e:p.e,mode:p.mode,capital:p.entryBalance,stop:p.stop,tp:p.tp,atr:m?.atr,zone:p.thesis?.zone?.v,vw:m?.anchors?.daily?.v,
 next:p.nextFunding,adverse:0,regime:p.context32?.structure,entries:{},models:{},trail:{},side:p.d}
 const hist=v.adapt[j.regime]||{}
 const best=Object.entries(hist).filter(([,a])=>a.opps>=30&&a.n>=15&&a.net>0).sort((a,b)=>b[1].net/b[1].opps-a[1].net/a[1].opps)[0]
 j.adaptive=best?+best[0]:m?.volatility==='Expansion'?4:p.thesis?.location==='Value edge'?6:m?.regime==='Trend'?8:3
 for(const k of methods)j.entries[k]={}
 for(const mode of presets){
  const row=j.entries['Mode '+mode.name]={}
  if(!fill(j,row,q,b,t,mode))row.unknown=true
 }
 for(const [k,scale,extra] of [['ET0 Immediate',1,0],['Half depth',.5,0],['Extra 10bp',1,.001]]){
  const row=j.entries[k]={}
  if(!fill(j,row,q,b,t,presets.find(x=>x.name===p.mode),scale,extra))row.unknown=true
 }
 j.entries['Delay 2s']={}
 leverage(j,p,q,b,t)
 j.size=p.size;j.margin=p.margin;j.risk=p.plannedLoss;j.paid=-p.fees
 for(const k of trails)j.trail[k]={floor:-p.plannedLoss,peak:0}
 v.jobs.push(j)
}
function protect(j,q,b,t,m,l,rates){
 const d=j.d,price=available(q,b,t,-d,j.size)
 for(const r of rates)j.paid-=d*j.size*q.mark*r.rate
 for(const [k,r] of Object.entries(j.trail)){
  if(r.result||r.unknown)continue
  if(price==null){r.unknown=true;continue}
  const fill=price*(1-d*slip),net=j.paid+j.size*((fill-j.e)*d-fee*fill)
  r.peak=Math.max(net,r.peak)
  const peak=r.peak/j.margin,atr=m?.atr*j.size
  let floor=r.floor
  if(k.endsWith('pp')&&peak>=.5)floor=r.peak-parseInt(k)*j.margin/100
  if(k==='ATR'&&atr>0&&peak>=.5)floor=r.peak-atr
  if(k==='Milestones')for(const [hit,keep] of [[.5,.1],[1,.25],[1.5,.75],[2,1],[3,1.75],[5,3]])if(peak>=hit)floor=keep*j.margin
  if(k==='Structure'){
   const level=m?.levels?.[d>0?'3m support':'3m resistance']
   if(level&&d*(price-level)>0)floor=j.paid+j.size*((level*(1-d*slip)-j.e)*d-fee*level*(1-d*slip))
  }
  const fading=l?.sustained===-d||l?.trap===d
  if(k==='Adaptive runner'&&peak>=.75)floor=r.peak-(fading?.25:l?.sustained===d?1:.5)*j.margin
  if(k==='Uncapped'&&peak>=1)floor=r.peak-j.risk
  r.floor=Math.max(r.floor,floor)
  if(net<=r.floor||k==='Momentum'&&fading&&peak>.25||t-j.t>=86400000)
   r.result={net,exit:t,why:net<=r.floor?'Stop':t-j.t>=86400000?'24h':'Flow'}
 }
}
function tally(a,row,ref){
 if(row.unknown||!ref){a.unknown++;return}
 a.opps++;if(row.partialFill)a.partialFills=(a.partialFills||0)+1
 const r=row.result
 if(!r){a.miss+=+(ref.net>0);a.avoid+=+(ref.net<0);return}
 perf(a,r.net)
 a.delay+=row.delay||0;a.improve+=row.improve||0;a.fees+=r.fees||0;a.funding+=r.funding||0;a.slip+=r.slip||0
 a.survivals=(a.survivals||0)+Number(!!row.survival);a.liq+=+(r.why==='Liquidation');a.stops+=+(r.why==='Stop')
 a.mae+=r.mae||0;a.mfe+=r.mfe||0;a.pre+=row.pre||0
 if(r.green!=null){a.green+=r.green;a.profitable++}
}
function finish(v,j,emit){
 for(const [k,r] of Object.entries(j.models)){
  if(r.result?.why==='Liquidation'){
   const stop=j.models[k.replace(/(cross|isolated)$/,'stop')]?.result
   if(stop&&stop.exit>r.result.exit)r.survival=true
  }
 }
 const ref=j.entries['ET0 Immediate'].result
 for(const [k,row] of Object.entries(j.entries)){
  if(methods.includes(k)){
   for(const sec of waits)tally(bucket(v.timing,k+' · '+sec+'s'),row.delay>sec*1000?{}:row,ref)
   if(k!==methods.at(-1))tally(bucket(v.adapt[j.regime]??={},String(methods.indexOf(k))),row,ref)
  }else tally(bucket(v.timing,k),row,ref)
 }
 for(const [k,r] of Object.entries(j.models))tally(bucket(v.models,k),r,r.result)
 for(const [k,r] of Object.entries(j.trail))tally(bucket(v.trail,k),r,r.result)
 v.completed++;emit('paired-study',j)
}
export function advance(v,t,q,b,packet,l,trends,presets,emit){
 for(const j of v.jobs){
  const m=packet.micro,d=j.d,age=t-j.t
  const rates=(packet.settlements||[]).filter(x=>x.at>j.last&&x.at<=t)
  if(t-j.last>18000||t-q.ts>3000||t-q.mt>3000||!j.next||j.next<=t&&!rates.some(x=>x.at===j.next)){
   v.gaps++;j.done=true;emit('study-gap',{id:j.id,t});continue
  }
  j.last=t;j.next=packet.nextFunding||j.next
  const entry=px(q,d),close=px(q,-d)
  j.adverse=Math.min(j.adverse,d*(close/j.e-1))
  if(!j.cancel)j.cancel=age>900000?'Expired':d*(close-j.tp)>=0?'Target reached':d*(close-j.stop)<=0?'Stop crossed':
   trends.every(x=>x.d===-d)?'Opposite trend':!b||Math.abs(b.ts-t)>2500||t-q.ts>3000?'Stale depth':
   (q.ask-q.bid)+entry*.0018>=d*(j.tp-entry)?'Costs':null
  if(!j.cancel&&j.atr&&j.zone&&l?.sustained===-d&&d*(close-j.zone)<-.25*j.atr)j.cancel='Structure failed'
  if(j.zone&&d*(close-j.zone)<=0)j.touched=true
  if(j.vw&&d*(close-j.vw)<=0)j.cross=true
  const improve=d*(j.e-entry*(1+d*slip))
  const tests=[... [.001,.0025,.005].map(x=>improve>=j.e*x),...[.25,.5,.75].map(x=>j.atr&&improve>=j.atr*x),
   j.touched&&d*(close-j.zone)>0,j.cross&&d*(close-j.vw)>0&&l?.sustained===d,l?.sustained===d,l?.signals?.MS===d]
  tests.push(tests[j.adaptive])
  for(const [name,row] of Object.entries(j.entries)){
   if(row.result||row.unknown||row.cancel)continue
   if(row.p){
    update(row,q,b,t,rates)
    if(row.p&&age>=86400000){row.unknown=true;delete row.p}
   }else if(j.cancel){row.cancel=j.cancel;if(j.cancel==='Stale depth')row.unknown=true}
   else if(q.ts>j.t&&(name==='Delay 2s'?age>=2000:tests[methods.indexOf(name)])){
    if(!fill(j,row,q,b,t,presets.find(x=>x.name===j.mode)))row.unknown=true
   }
  }
  for(const r of Object.values(j.models))runModel(r,j,q,b,t,rates)
  protect(j,q,b,t,m,l,rates)
  if([...Object.values(j.entries),...Object.values(j.models),...Object.values(j.trail)].every(r=>r.result||r.unknown||r.cancel)){
   finish(v,j,emit);j.done=true
  }
 }
 v.jobs=v.jobs.filter(j=>!j.done)
}
