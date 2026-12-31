// V3.5 observational study. All positions here are copies, never executable orders.
import {hold,protect,runners} from './hold.mjs'
import {plan} from '../worker/index.js'
import {liquidation,spec} from './forward.mjs'
const fee=.0005,slip=.0004,hour=3600000
export const labels=['Full 3R','A · 75% off','B · 50% off','C · Structure','D · ATR','E · Momentum','F · Opposition',...runners]
export const initCapture=()=>({jobs:[],bins:{},episodes:{},skips:0,excluded:0,recent:[],memory:[],seen:{},delays:0})
const price=(q,d)=>(d>0?q.bid:q.ask)*(1-d*slip)
const unit=(e,d,x)=>d*(x-e)-fee*x
function start(p){return {e:p.e,d:p.d,n:p.size,left:p.size,risk:p.plannedLoss,cash:-p.fees,peak:0,floor:-p.plannedLoss,margin:p.margin,funding:0}}
function close(r,t,net,why){r.end=t;r.net=net;r.why=why}
function mark(r,q,t,m,k,rate,h){
 if(r.end)return
 const {d,e,risk}=r,x=price(q,d),per=unit(e,d,x)
 const funding=-rate*r.left*d*q.mark
 r.cash+=funding;r.funding+=funding
 const net=r.cash+r.left*per
 r.peak=Math.max(r.peak,net)
 if(k==='isolated'){
  const tier=spec.tiers.find(([lots])=>r.n*100<=lots)
  if(!tier||tier[2]<50){r.unknown=true;return}
  if(liquidation(r.n,e,d,q.mark,r.margin-e*r.n*fee,r.funding,tier[1]))return close(r,t,net,'Liquidation estimate')
 }
 if(net<=r.floor)return close(r,t,net,r.hit||r.floor>=0?'Trail':'Stop')
 if(k===12&&r.peak>=r.margin&&!r.hit&&net<3*risk){
  r.floor=Math.max(r.floor,0)
  return protect(r,k,t,net,m,h,close)
 }
 if(!r.hit&&net>=3*risk){
  r.hit=t
  if(typeof k!=='number'||k===0)return close(r,t,net,'Target')
  const qty=Math.floor((k===1?.75:(k===2||k===13)?.50:0)*100*r.n+1e-8)/100
  r.left-=qty;r.cash+=qty*per;r.partial=qty
  // Keep booked gains. The remainder has a cost-adjusted break-even floor.
  r.floor=Math.max(0,r.cash-e*r.left*fee)
 }
 if(!r.hit)return
 if(k>=7)return protect(r,k,t,net,m,h,close)
 const atr=m?.atr
 if(k===3){
  const z=m?.levels?.[d>0?'3m support':'3m resistance']
  if(z>0&&atr>0)r.floor=Math.max(r.floor,r.cash+r.left*unit(e,d,(z-d*.25*atr)*(1-d*slip)))
 }
 if(k===4&&atr>0)r.floor=Math.max(r.floor,r.peak-2*atr*r.left)
 if(k===5||k===6){
  const f=m?.fast,s=m?.slow
  if(!f?.ready||!s?.ready){r.since=null;return}
  const effective=w=>w.delta*d>0&&w.move*d>0
  const opposite=w=>w.delta*d<0&&w.move*d<0
  const exit=k===5?!effective(f)&&!effective(s):opposite(f)&&opposite(s)
  r.since=exit?r.since??t:null
  if(exit&&t-r.since>=15000)return close(r,t,net,k===5?'Momentum faded':'Opposing flow')
 }
 if(net<=r.floor)return close(r,t,net,'Trail')
}
export function describe(m,l,p){
 const d=p.d,f=m?.fast,s=m?.slow,atr=m?.atr
 const flow=w=>!w?.ready?'Unknown':!w.delta?'Balanced':Math.abs(w.buy-w.sell)<.2*(w.buy+w.sell)?'Mixed':
  Math.abs(w.move)<=.02*atr?'Possible absorption':w.delta*w.move<0?'Possible trap':w.delta*d>0?'Effective':'Opposing'
 const pair=[flow(f),flow(s)]
 const env=!atr||!s?.ready||!f?.ready?'Unknown':
  m.bias&&s.move*m.bias<-.8*atr?'Violent reversal':
  f.label==='Possible exhaustion'||(s.move*d>0&&s.acceleration<.7)?'Exhaustion':
  m.bias&&m.volatility==='Expansion'&&l?.sustained===m.bias?'Accelerating trend':
  m.bias&&m.persistence>=.5?'Established trend':
  m.regime==='Range'&&m.volatility==='Compression'&&s.delta>0?'Possible accumulation':
  m.regime==='Range'?'Sideways':'Early trend'
 const levels=l?.levels||[],behind=levels.find(z=>(p.e-z.v)*d>0),ahead=levels.find(z=>(z.v-p.e)*d>0)
 const invalid=atr&&behind?behind.v-d*.25*atr:null
 const loss=invalid>0?p.e*fee-unit(p.e,d,invalid*(1-d*slip)):null
 const qty=loss>0?Math.min(p.size,Math.floor(p.plannedLoss/loss*100)/100):null
 const room=loss>0&&ahead?(unit(p.e,d,ahead.v*(1-d*slip))-p.e*fee)/loss:null
 const anchor=m?.anchors?.daily
 return {env,pair,atr,invalid,qty,room,fits:qty==null?null:qty>=p.size,level:behind?.name,obstacle:ahead?.name,
  extended:anchor&&atr?(p.e-anchor.v)*d/atr:null,anchor,levels:m?.levels,value:m?.elapsed>=900000?m.area:null,
  sweep:l?.rejection?.name,location:l?.behavior,flow:[f,s].map(w=>w?.ready?[w.delta,w.move,w.acceleration]:null)}
}
function add(v,k,x){
 const b=v.bins[k]??={n:0,sum:0,w:0,peak:0,dd:0}
 b.n++;b.sum+=x;b.w+=+(x>0);b.peak=Math.max(b.peak,b.sum);b.dd=Math.max(b.dd,b.peak-b.sum)
}
export function enroll(v,p,packet,t,context,emit,tag='Primary'){
 if(v.jobs.length>=48){v.skips++;return}
 const key=[tag,p.mode,p.d,context.env,...context.pair].join('/')
 const prior=v.memory.filter(x=>x.key===key&&x.end<t)
 const train=prior.slice(0,30),test=prior.slice(30)
 const mean=a=>a.length?a.reduce((s,x)=>s+x.r,0)/a.length:null
 const memory={n:prior.length,train:mean(train),forward:mean(test),losses:prior.filter(x=>x.r<0).length}
 const j={id:p.id,t,last:t,next:packet.nextFunding,d:p.d,e:p.e,mode:p.mode,key,tag,memory,env:context.env,
  paths:(tag==='Primary'?labels:[0]).map(()=>start(p)),modes:{},early:0,high:0,low:0}
 if(tag==='Primary')for(const mode of context.presets||[]){
  const u=plan({d:p.d,full3R:true,arm:'P'},packet.quote,0,{...mode,balance:p.entryBalance})
  if(u)j.modes[mode.name]=[start(u),start(u)]
 }
 v.jobs.push(j)
 emit('capture-start',{id:j.id,t,tag,key,memory,context,entry:p.e,size:p.size,stop:p.stop,tp:p.tp,risk:p.plannedLoss})
}
export function advanceCapture(v,packet,t,emit,trends=[]){
 const q=packet.quote
 for(const j of v.jobs){
  if(t<=j.last)continue
  const rates=(packet.settlements||[]).filter(x=>x.at>j.last&&x.at<=t)
  if(t-j.last>18000||!j.next||j.next<=t&&!rates.some(x=>x.at===j.next)||rates.some(r=>!Number.isFinite(r.rate))){
   j.done=true;v.excluded++;emit('capture-excluded',{id:j.id,t,reason:'Gap or missing funding'});continue
  }
  if(packet.nextFunding>t)j.next=packet.nextFunding
  j.last=t
  const rate=rates.reduce((x,y)=>x+y.rate,0),m=packet.micro,c=j.paths[0]
  const before=c.end
  const h=j.tag==='Primary'?hold(packet,trends,j.d,t):null
  j.paths.forEach((r,k)=>mark(r,q,t,m,k,rate,h))
  if(h){
   j.hold=h
   for(const [k,r] of j.paths.entries())if(r.end===t||r.hit===t)
    emit('capture-leg',{id:j.id,t,k,label:labels[k],reason:r.why||'3R reached',net:r.net,floor:r.floor,left:r.left,classification:h.classification})
  }
  for(const pair of Object.values(j.modes))pair.forEach((r,i)=>mark(r,q,t,m,i?'isolated':'stop',rate))
  const x=price(q,j.d)
  if(!before){
   if(t-j.t<=60000)j.early=Math.min(j.early,j.d*(x-j.e)/j.e)
   if(!j.delay&&t-j.t>=60000)j.delay={at:t,benefit:j.d*(j.e-(j.d>0?q.ask:q.bid)*(1+j.d*slip))/j.e}
   if(c.end){j.out=x;j.end=c.end}
  }else if(t-c.end<=hour){
   const extra=(x-j.out)*j.d*c.n/c.risk
   j.high=Math.max(j.high,extra);j.low=Math.min(j.low,extra)
   if(c.why==='Stop'&&extra+c.net/c.risk>=3)j.recovered=true
  }
  if(t-j.t>=24*hour)for(const r of [...j.paths,...Object.values(j.modes).flat()]){
   if(!r.end&&!r.unknown)close(r,t,r.cash+r.left*unit(r.e,j.d,x),'24h time exit')
  }
  if(c.end&&j.out==null){j.out=x;j.end=c.end}
  if(!c.end||t-c.end<hour||j.paths.some(r=>!r.end)||Object.values(j.modes).flat().some(r=>!r.end&&!r.unknown))continue
  j.done=true
  const R=c.net/c.risk
  add(v,j.tag,R)
  if(j.tag==='Primary'){
   add(v,'After exit',j.high);add(v,'Giveback',(c.peak-c.net)/c.risk)
   j.paths.forEach((r,k)=>{add(v,labels[k],r.net/r.risk);add(v,'lift'+k,(r.net-c.net)/r.risk);add(v,'blocked'+k,r.blocked||0)})
   for(const [name,[stop,iso]] of Object.entries(j.modes)){
    if(iso.unknown)continue
    add(v,name+' stop',stop.net/stop.risk);add(v,name+' isolated',iso.net/iso.risk);add(v,name+' liquidations',+(iso.why==='Liquidation estimate'))
   }
  }
  v.memory.push({key:j.key,end:t,r:R});if(v.memory.length>1500)v.memory.shift()
  v.recent.unshift({id:j.id,tag:j.tag,env:j.env,t:j.t,R,high:j.high,early:j.early,why:c.why,memory:j.memory});v.recent.length=Math.min(v.recent.length,16)
  emit('capture-result',j)
 }
 v.jobs=v.jobs.filter(j=>!j.done)
}
export function observeCapture(v,packet,t,a,trends,l,primary,presets,emit){
 advanceCapture(v,packet,t,emit,trends)
 const p=primary.position,q=packet.quote,m=packet.micro
 if(p?.opened===t&&p.id!==v.lastId){
  v.lastId=p.id
  for(const j of v.jobs)if(j.id!==p.id){
   if(j.tag==='Primary')for(let k=1;k<j.paths.length;k++){if(!j.paths[k].end)j.paths[k].blocked=(j.paths[k].blocked||0)+1}
   else if(!j.paths[0].end)j.displaced??=p.id
  }
  enroll(v,p,packet,t,{...describe(m,l,p),presets},emit)
 }
 v.hold=p?{...hold(packet,trends,p.d,t),id:p.id}:null
 if(!a?.d||a.pace<1||!a.recovery||!l||primary.paused)return
 const d=a.d
 const sim=plan({d,arm:'P',full3R:true},q,0,{...primary.limits,balance:primary.balance})
 if(!sim)return
 const z=describe(m,l,sim)
 const high=trends.slice(3).every(x=>x.d===d)
 const pull=trends.slice(0,2).some(x=>x.body*d<0||x.d*d<0)
 const level=m.levels[d>0?'3m resistance':'3m support']
 const breakout=level>0&&(q.last-level)*d>0
 const type=l.signals.MS===d?'Sweep':breakout?'Breakout':high&&pull?'Pullback':high?'Continuation':null
 const confirmed=a.recovery.move*d>0
 v.live={...z,t,type,d,confirmed}
 if(!type||p?.opened===t)return
 const status=p?p.d===d?'Same side':'Opposite side':'Flat'
 const tag=type+' · '+status+(confirmed?'':' · failed flow'),key=type+'/'+d+'/'+status+'/'+confirmed
 if(t-(v.seen[key]??-Infinity)<900000)return
 v.seen[key]=t
 v.episodes[tag]=(v.episodes[tag]||0)+1
 const reason=primary.reason
 if(status==='Same side'){
  emit('capture-watch',{t,tag,d,confirmed,reason,trade:p?.id});return
 }
 enroll(v,{...sim,id:crypto.randomUUID()},packet,t,{...z,reason,trade:p?.id,confirmed},emit,tag)
}

export {start as startCopy,mark as markCopy}
