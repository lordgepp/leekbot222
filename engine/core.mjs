import {sizingLab,sizeTick} from './sizing.mjs'
import {createLab,tickLab} from './filters.mjs'
import {initial,liveSignal,feature,patterns,candles,execute,manual} from '../worker/index.js'
import {names,vector,walk,rollback} from './study.mjs'
import {pullbackSignal,pullbackRule,trendFeature,trendRule,trendIds,stopIds,entryIds,entryFilter,trialIds,pressure,facts,filter} from './experiments.mjs'
import {shadows,simulate} from './replay.mjs'
import {assess,gate,gates,evolve,observe,review} from './intel.mjs'
import {arms,choose,locate,manage,thesis,similar} from './structure.mjs'
import {exits,setExit,updateExit} from './exits.mjs'
import {advance,begin} from './forward.mjs'
import {track,newPath,lossScreens,init32,roll,grade,context32} from './evidence.mjs'
import {initCapture,observeCapture} from './capture.mjs'
export const version='pace-3.5.0'
export const presets=[{name:'Core',marginPct:2,stopMultiple:1},{name:'Fast',marginPct:3.5,stopMultiple:1.25},{name:'Max',marginPct:5,stopMultiple:1.5}]
// One authorized cash adjustment on the original shared ledger only.
// The revision write persists the receipt, cash and journal together.
export function refillDecember(state,history,t){
 const s=state.accounts.P,p=s.position,trade='8fd193e9-8f4d-4736-b8bc-35b3f7f34554'
 if(s.dec31Receipt||state.version!=='pace-2.6.0'||(p?.id!==trade&&!history.P.some(x=>x.id===trade)))return []
 const before=s.balance+(p?p.gross-p.fees+(p.funding||0):0),amount=2000-before
 if(!(amount>0&&Number.isFinite(amount)))return []
 s.balance+=amount;s.startingBalance+=amount;s.customCapital=true
 s.dec31Receipt={before,amount,after:2000,t}
 log(s,t,'Paper deposit','+'+amount.toFixed(2)+' USDT · P&L preserved')
 const out=[]
 event(out,'P',t,'deposit',s.dec31Receipt)
 return out
}
// One-time top-up, bound to the original primary ledger and strategy release.
export function refill31(state,history,t){
 const s=state.accounts.P
 if(state.version!=='pace-3.1.0'||s.refill31||s.dec31Receipt?.t!==1798725762276||
   !history.P.some(x=>x.id==='8fd193e9-8f4d-4736-b8bc-35b3f7f34554'))return []
 const p=s.position,before=s.balance+(p?p.gross-p.fees+(p.funding||0):0)
 const amount=Math.max(0,2000-before)
 if(!Number.isFinite(amount))return []
 s.balance+=amount;s.startingBalance+=amount;s.customCapital=true
 s.refill31={t,before,amount,after:before+amount,version:state.version}
 const out=[]
 log(s,t,'Paper deposit','+'+amount.toFixed(2)+' USDT · v3.1.0 · history preserved')
 event(out,'P',t,'deposit',s.refill31)
 return out
}
export function configure(state,mode,t){
 const preset=presets.find(x=>x.name===mode)
 if(!preset)return false
 for(const a of Object.values(state.accounts))a.limits={...preset}
 for(const study of [state.study,state.trial,state.entryStudy,state.stopStudy,state.trendStudy])if(study){
  study.modeChanged=t;study.challenger=null
 }
 return true
}
const B=900000,day=86400000
export const ids=Object.keys(names)
export function fresh(){
 const accounts=Object.fromEntries(ids.map(id=>[id,{...initial(),limits:{...presets[0]}}]))
 accounts.P.manual={balance:2000,startingBalance:2000,position:null,trades:[]}
 return {version,accounts,study:{current:'B',round:1,cut:0},checked:0}
}
export const emptyHistory=()=>Object.fromEntries(ids.map(k=>[k,[]]))
function event(out,k,t,type,value){out.push({id:crypto.randomUUID(),k,t,type,value})}
function log(s,t,what,detail){
 s.log.unshift({t,what,detail});s.log.length=Math.min(50,s.log.length)
}
function miss(out,k,s,t,reason,pace,decision){
 const key=Math.floor(t/B)+'/'+reason
 s.reason=reason
 if(s.missed===key)return
 if(arms[k]){
  const bucket=Math.floor(t/60000)
  if(s.rejected?.bucket!==bucket)s.rejected={bucket,reasons:[]}
  if(s.rejected.reasons.includes(reason))return
  s.rejected.reasons.push(reason)
 }
 s.missed=key
 const msg=(pace!=null?pace.toFixed(4)+'× · ':'')+reason
 event(out,k,t,'skip',{reason,pace,decision})
 if(decision){
  s.lastFilter={t,reason,decision}
  if(decision.memory&&t<decision.memory.until)s.lastMemory=s.lastFilter
 }
 log(s,t,'Skipped',msg)
}
export function quoteOK(q,t){
 return q&&['ts','last','bid','ask','mt','mark'].every(k=>Number.isFinite(q[k])&&q[k]>0)&&q.ask>=q.bid&&[q.ts,q.mt].every(x=>t-x>=-2000&&t-x<18000)
}
export function confirmed(packet,t){
 return [3,5,15,30,60].map((minutes,j)=>{
  const ms=minutes*60000,end=Math.floor(t/ms)*ms
  try{const bars=candles(packet.sets[5-j],ms,end,60),last=bars.at(-1);return {minutes,end,body:last.c-last.o,...trendFeature(bars)}}
  catch{return {minutes,end,d:null}}
 })
}
function context(packet,a,t){
 const f=[],end=Math.floor(t/B)*B
 let pattern=''
 for(let i=0;i<4;i++){
  const ms=[day,3600000,1800000,B][i]
  try{
   let arr=candles(packet.sets[i],ms,Math.floor(end/ms)*ms,60)
   if(i===3)arr=arr.slice(1).concat(packet.live)
   f[i]=feature(arr)
   if(i===3)pattern=patterns(arr,f[i],a.d).setup
  }catch{f[i]=null}
 }
 const aligned=f.filter(x=>x?.d===a.d).length
 return {f,aligned,pattern,trend:f[0]?.d===a.d&&f[1]?.d===a.d&&aligned>=3,confirmation:!!pattern&&(a.candle.c-a.candle.o)*a.d>0}
}
function markPosition(p,q,packet,t,out,k){
 if(!p)return
 const last=p.observedAt||p.opened
 if(t-last>18000)p.gap=true
 const diff=p.d*((p.d===1?q.bid:q.ask)-p.e)/p.e
 p.mfe=Math.max(p.mfe||0,diff);p.mae=Math.min(p.mae||0,diff)
 for(const r of packet.settlements||[]){
  if(r.at<=p.opened||r.at>t||r.at<=(p.fundedThrough||0))continue
  if(last>r.at+60000)p.fundingUnknown=true
  const quantity=p.size-(p.fills||[]).filter(f=>f.t<r.at).reduce((n,f)=>n+f.qty,0)
  const adjustment=-p.d*quantity*q.mark*r.rate
  p.funding=(p.funding||0)+adjustment;p.fundedThrough=r.at
  event(out,k,t,'funding',{id:p.id,adjustment,rate:r.rate,at:r.at,estimatedMark:q.mark})
 }
 if(!p.nextFunding&&!packet.nextFunding)p.fundingUnknown=true
 if(p.nextFunding&&p.nextFunding<=t&&!(p.fundedThrough>=p.nextFunding))p.fundingUnknown=true
 if(packet.nextFunding&&packet.nextFunding>t)p.nextFunding=packet.nextFunding
 p.observedAt=t
}
export function step(state,history,packet,t){
 const out=[],q=packet.quote
 const brain=state.brain??={started:t,policy:'I0',timeline:[],follow:[]}
 const emit=(type,value)=>{
  event(out,'P',t,type,value)
  if(brain.forward&&['promotion','rollback','evaluation'].includes(type)){
   const updates=brain.forward.updates??=[]
   updates.unshift({t,type,id:value.id||value.to,reason:value.reason,passed:value.result?.passed})
   updates.length=Math.min(updates.length,80)
  }
  brain.timeline.unshift({t,type,value:type==='counterfactual'?{id:value.id,completed:value.results.length}:value})
  if(type==='missed')brain.lastMiss=value
  if(type==='counterfactual')brain.lastScenario=value
  brain.timeline.length=Math.min(brain.timeline.length,24)
 }
 if(!brain.initialized){
  brain.initialized=true
  for(const r of history.P.slice(-100))if(r.id&&r.exit<t)emit('retrospective',review(r,history.P))
  emit('learning',{version,reason:'Forward evidence starts. Older outcomes remain descriptive.'})
 }
 if(brain.mode!==state.accounts.P.limits.name){
  const prior=brain.mode
  brain.checkedDay=null
  if(prior){
   brain.cohorts??={}
   brain.cohorts[prior]={lab:brain.lab,started:brain.started}
   brain.lab=brain.cohorts[state.accounts.P.limits.name]?.lab||{}
   brain.started=brain.cohorts[state.accounts.P.limits.name]?.started||t
   if(brain.policy!=='I0')emit('rollback',{from:brain.policy,to:'I0',reason:'Owner changed mode'})
   brain.policy='I0'
  }
  brain.mode=state.accounts.P.limits.name
 }
 if(!state.trial){
  state.trial={current:'G',round:1,cut:t,started:t}
  event(out,'G',t,'trial',{version,accounts:trialIds})
 }
 state.checked=t
 state.trends=confirmed(packet,t)
 if(!state.entryStudy){
  state.entryStudy={current:'N',started:t,cut:t-1,round:1}
  event(out,'N',t,'trial',{version,accounts:entryIds})
 }
 if(!state.stopStudy){
  state.stopStudy={current:'N',started:t,cut:t-1,round:1}
  event(out,'N',t,'trial',{version,accounts:stopIds})
 }
 if(!state.trendStudy){
  state.trendStudy={current:'N',started:t,cut:t-1,round:1}
  event(out,'N',t,'trial',{version,accounts:trendIds})
 }
 const good=quoteOK(q,t)&&(!state.quote||q.ts>=state.quote.ts&&q.mt>=state.quote.mt)
 let a=null
 try{a=liveSignal(packet,t)}catch{}
 const baseline=a
 a=pullbackSignal(baseline,packet.micro,t)
 state.signal=a?{pace:a.pace,d:a.d,source:a.setup,recovery:a.recovery,researchSide:baseline.d,delta:a.delta,end:a.end}:null
 state.error=good?null:'Stale or missing bid, ask or mark'
 if(!good){
  state.flow=[]
  for(const k of ids)miss(out,k,state.accounts[k],t,state.error,a?.pace)
  return out
 }
 state.quote=q;state.evaluated=t
 const ctx=a?context(packet,a,t):null
 const prev=state.paces??=[]
 while(prev.length&&prev[0].at<t-60000)prev.shift()
 const ref=prev.find(x=>x.at<=t-30000&&x.end===a?.end)
 if(a&&(!prev.length||t-prev.at(-1).at>=1000))prev.push({at:t,end:a.end,pace:a.pace})
 const acceleration=!!(ref&&a.pace>=ref.pace*1.2&&a.pace>ref.pace)
 const market={trends:state.trends,price:q.last,spread:q.ask-q.bid,observed:(packet.tape?.buy||0)+(packet.tape?.sell||0),full:!!packet.tape?.full,pattern:ctx?.pattern,rate:packet.rate??null,acceleration,depth:packet.depth,quoteAge:t-q.ts}
 const tapeStats={observed:market.observed,full:market.full}
 market.observed=a?.recovery?a.recovery.buy+a.recovery.sell:0;market.full=!!a?.recovery
 state.market=market
 const flow=pressure(state,packet.tape,t)
 const info=baseline?facts(packet,baseline,flow):null
 const primary=state.accounts.P
 const v=a?vector({...a,aligned:ctx.aligned},market):null
 const x=a?assess(a,v,market,packet,history.P,t,primary.limits.name,flow):null
 if(x)x.bar=packet.frames?.['3m']?.bar
 if(!brain.exitStarted){
  brain.exitStarted=t
  event(out,'TP0',t,'trial',{started:t,exits})
 }
 const micro=packet.micro,location=locate(micro,q.last)
 const lab=brain.structure??={started:t,triggers:{},skipped:{}}
 lab.market=micro;lab.location=location;lab.checks={}
 lab.preview=a?.d?thesis({...a,arm:'P',full3R:true},primary,q,t,micro,location):null
 if(lab.preview)lab.preview.memory=similar(history.P,lab.preview,primary.limits.name)
 const researchEvent=(type,value)=>event(out,'P',t,type,value)
 if(!brain.forward){
  brain.forward=init32(t,primary)
  brain.forward.missed=brain.misses||0
  researchEvent('study-start',{version,t})
 }
 const study32=brain.forward
 roll(study32,history,primary,t,brain,researchEvent)
 study32.current=context32(study32,packet,t)
 study32.grade=grade(a,x,micro,location,lab.preview,study32.current,q,t,primary.limits)
 advance(study32,t,q,packet.depth,packet,location,state.trends,presets,researchEvent)
 brain.current=x
 if(x){
  brain.decisions=(brain.decisions||0)+1
  if(brain.lastSignal!==a.end&&a.pace>=1&&a.d){
   brain.lastSignal=a.end;brain.signals=(brain.signals||0)+1
   event(out,'P',t,'candidate',{quality32:study32.grade,context32:study32.current,thesis:lab.preview,micro,intel:x,quote:q,live:packet.live,flow,oi:packet.oi??null,frames:packet.frames})
  }
 }
 brain.openArms=Object.keys(gates).filter(k=>state.accounts[k]?.position)
 if(!brain.lab||brain.checkedDay!==Math.floor(t/day)){
  evolve(brain,history,t,emit);brain.checkedDay=Math.floor(t/day)
 }
 simulate(brain,q,packet,state.trends[2].d,t,emit)
 const main={a,ctx,v,x,market}
 const oldCtx=baseline?context(packet,baseline,t):null
 const oldMarket={...market,...tapeStats,pattern:oldCtx?.pattern}
 const oldV=baseline?vector({...baseline,aligned:oldCtx.aligned},oldMarket):null
 const research={a:baseline,ctx:oldCtx,v:oldV,market:oldMarket,x:baseline?assess(baseline,oldV,oldMarket,packet,history.P,t,primary.limits.name,flow):null}
 if(research.x)research.x.bar=packet.frames?.['3m']?.bar
 const m=primary.manual,mp=m.position
 markPosition(mp,q,packet,t,out,'manual')
 manual(primary,q,t)
 if(mp&&!m.position)event(out,'manual',t,'close',m.trades[0])
 m.trades=m.trades.slice(0,24)
 let closed=false
 for(const k of ids){
  const {a,ctx,v,x,market}=k==='P'?main:research
  const s=state.accounts[k],p=s.position,rule=k==='P'?pullbackRule(state.trends,a):trendRule(k,state.trends,a?.d)
  const pick=arms[k]&&a?choose(k,a,micro,location,rule,lab.triggers,q,t):null
  const threshold=pick?.threshold??rule.threshold
  if(pick)lab.checks[k]=pick
  const old=p?.fills.length
  markPosition(p,q,packet,t,out,k)
  if(p?.holdTrend)p.trendExit=state.trends[2].d===-p.d
  manage(p,micro,location,q,t)
  if(p?.exitRule)updateExit(p,q,location?.sustained)
  track(p,q,t)
  execute(s,q,t,null)
  if(p){
   if(p.fills.length!==old)event(out,k,t,'fill',{id:p.id,...p.fills.at(-1)})
   if(!s.position){
    const r=s.trades[0]
    track(r,q,t,r.net)
    r.duration=t-r.opened;r.quality=r.gap?'gap':r.fundingUnknown?'funding pending':'sampled'
    const analysis=review(r,history[k])
    history[k].push(r);event(out,k,t,'close',r);closed=true
    if(k==='P'){
     emit('diagnosis',analysis)
     brain.follow.push({id:r.id,exit:t,last:t,i:0,d:r.d,fill:r.fill,tp:r.tp,high:q.last,low:q.last})
     evolve(brain,history,t,emit)
    }else {
     event(out,k,t,'diagnosis',analysis)
     const batch=brain.researchFollow??=[]
     if(batch.length<2048)batch.push({k,id:r.id,exit:t,last:t,i:0,d:r.d,fill:r.fill,tp:r.tp,high:q.last,low:q.last})
     else event(out,k,t,'coverage',{id:r.id,reason:'Follow-up capacity reached'})
    }
    s.trades=s.trades.slice(0,k==='P'?12:1)
   }else if(a?.pace>=threshold&&a.end>p.signal.end)miss(out,k,s,t,'Already in position',a.pace)
   continue
  }
  if(!a){miss(out,k,s,t,'Waiting for fresh 15m candle and 20-bar baseline');continue}
  if(history[k].at(-1)?.fills?.at(-1)?.quote?.ts>=q.ts){s.reason='Waiting for a new quote after exit';continue}
  let why=primary.paused?'Emergency pause':pick?pick.why:a.pace<threshold?'Below '+Number(threshold.toFixed(4))+'× pace':!a.d?rule.key==='G-pullback'?rule.reason:'No direction':
   rule.reason?rule.reason:
   k==='D'&&!ctx.trend?'Daily, hourly and third timeframe required':
   k==='E'&&!ctx.confirmation?'Waiting for pattern and candle direction':
   k==='F'&&!acceleration?'Need 20% pace increase over 30–60 seconds':null
  const policy=k==='P'||exits[k]?brain.policy:k
  if(!why&&gates[policy]){
   why=gate(policy,x,history[k],q.last)
   if(k==='P'&&why&&s.missed!==Math.floor(t/B)+'/'+why)emit('filtered',{policy,reason:why,price:q.last,score:x.score})
  }
  if(pick&&why&&a.pace>=1&&a.d&&!rule.reason&&!primary.paused&&lab.skipped[k]?.end!==a.end){
   lab.skipped[k]={end:a.end,n:(lab.skipped[k]?.n||0)+1,why}
  }
  if(why){miss(out,k,s,t,why,a.pace,k==='P'?{price:q.last,policy,side:a.d,regime:x.regime,score:x.score,zone:x.zone}:null);continue}
  const decision=(k==='AD'||k==='AG')?entryFilter('O',a,packet,t,history[k]):entryIds.includes(k)?entryFilter(k,a,packet,t,history[k]):trialIds.includes(k)?filter(k,a,info,history[k].at(-1),history.P,t):null
  if(decision?.reason){miss(out,k,s,t,decision.reason,a.pace,decision);continue}
  const side=pick?.d??a.d,aligned=side===a.d?ctx.aligned:ctx.f.filter(w=>w?.d===side).length
  const signal={...a,full3R:k==='P',d:side,setup:pick?arms[pick.type]:a.setup,slotEnd:q.ts,arm:k,stopATR:state.trends[2].atr,threshold,f:ctx.f,aligned,gates:{[pick?'Research trigger':'Required closed trends']:pick?true:!rule.reason,'Verified inputs':true,'Volume pace':a.pace>=threshold,'Side available':!!side}}
  const original=k==='P'?lab.preview:thesis(signal,s,q,t,micro,location,pick)
  if(pick&&original){
   original.memory=similar(history[k],original,s.limits.name)
   const block=['MI','MD','MX','MJ'].includes(k)&&!original.fits?'Invalidation outside available risk':
    ['MG','MD','MR','MF','MC','MP','MS','MX','MJ'].includes(k)&&!original.viable?'Target below round-trip cost':null
   if(block){miss(out,k,s,t,block,a.pace,original);continue}
  }
  const quality32=k==='P'?study32.grade:grade(signal,x,micro,location,original,study32.current,q,t,s.limits)
  execute(s,q,t,signal)
  if(!s.position){miss(out,k,s,t,s.reason||'Execution blocked',a.pace);continue}
  if(exits[k])setExit(s.position,k)
  if(pick?.timed)lab.triggers[k].used=true
  s.position.thesis=structuredClone(original)
  const intel=k==='P'?{...x,policy,frames:packet.frames,raw:{live:packet.live,tape:packet.tape,oi:packet.oi??null}}:
   {schema:1,policy,regime:x.regime,score:x.score,aligned:x.aligned,zone:x.zone}
  // Capture immutable inputs once per distinct signal, linked to all same-tick entries.
  if(!out.some(e=>e.type==='observation'))event(out,'P',t,'observation',{micro,quote:q,market,frames:packet.frames,tape:structuredClone(packet.tape),live:packet.live,oi:packet.oi??null})
  s.position.observationId=out.find(e=>e.type==='observation').id
  s.position.intel=structuredClone(intel)
  Object.assign(s.position,{id:crypto.randomUUID(),version,trendRule:pick?{research:pick.type,threshold}:rule,decision,account:k,leverage:50,vector:side===a.d?v:vector(signal,market),market,alignment:aligned,funding:0,nextFunding:packet.nextFunding,mfe:0,mae:0,observedAt:t})
  Object.assign(s.position,{quality32,context32:study32.current,path32:newPath()})
  track(s.position,q,t)
  s.missed=null
  if(k==='P'){
   s.position.screens32=lossScreens(history.P,s.position)
   begin(study32,s.position,micro,t,q,packet.depth,presets)
   const jobs=brain.shadows??=[]
   if(jobs.length<16)jobs.push(shadows(s.position))
   else emit('coverage',{reason:'Alternative exit queue full'})
  }
  event(out,k,t,'open',structuredClone(s.position))
 }
 try{
  const shadow=brain.filters??=createLab(t,presets)
  const reason=primary.paused?'Paused':pullbackRule(state.trends,a).reason||
   (a&&gates[brain.policy]?gate(brain.policy,x,history.P,q.last):null)
  tickLab(shadow,presets,packet,t,a&&{d:a.d,pace:a.pace,atr:state.trends[2].atr,regime:x?.regime},reason,
   (kind,row)=>event(out,'R36',t,'r36-'+kind,structuredClone(row)))
 }catch(err){
  if(brain.filters)brain.filters.errors++
  event(out,'R36',t,'r36-error',{message:String(err.message).slice(0,140)})
 }
 try{
  const sizes=brain.sizing??=sizingLab(presets,t)
  const reason=primary.paused?'Paused':pullbackRule(state.trends,a).reason||
   (a&&gates[brain.policy]?gate(brain.policy,x,history.P,q.last):null)
  sizeTick(sizes,presets,packet,t,a&&{d:a.d,pace:a.pace,atr:state.trends[2].atr},reason,
   row=>event(out,'R37',t,'sizing',row))
 }catch(err){
  if(brain.sizing)brain.sizing.errors++
  event(out,'R37',t,'sizing-error',{message:String(err.message).slice(0,140)})
 }
 const capture=brain.capture??=initCapture()
 try{
  observeCapture(capture,packet,t,a,state.trends,location,primary,presets,(type,row)=>event(out,'R35',t,type,structuredClone(row)))
 }catch(err){
  capture.errors=(capture.errors||0)+1;capture.excluded+=capture.jobs.length;capture.jobs=[]
  event(out,'R35',t,'capture-error',{message:String(err.message).slice(0,140)})
 }
 observe(brain,state,t,emit,(k,type,value)=>event(out,k,t,type,value))
 if(closed){
  const trendReview=rollback(state.trendStudy,history,t)||walk(state.trendStudy,history,t,trendIds)
  if(trendReview){state.trendStudy.latest=trendReview;event(out,'N',t,'review',trendReview)}
  const stopReview=rollback(state.stopStudy,history,t)||walk(state.stopStudy,history,t,stopIds)
  if(stopReview){state.stopStudy.latest=stopReview;event(out,'N',t,'review',stopReview)}
  const comparison=rollback(state.entryStudy,history,t)||walk(state.entryStudy,history,t,entryIds)
  if(comparison){state.entryStudy.latest=comparison;event(out,'N',t,'review',comparison)}
  const trialReview=rollback(state.trial,history,t)||walk(state.trial,history,t,trialIds)
  if(trialReview){state.trial.latest=trialReview;event(out,'G',t,'review',trialReview)}
  const review=rollback(state.study,history,t)||walk(state.study,history,t)
  if(review){state.study.latest=review;event(out,'P',t,'review',review)}
 }
 return out
}
export function control(state,action,payload,t){
 const s=state.accounts.P,q=state.quote,out=[]
 let rejected
 if(action==='pause'||action==='resume')s.paused=action==='pause'
 else if(action==='capital'){
  const n=payload.amount
  if(s.position||!Number.isFinite(n)||n<1||n>1e8||s.balance+n-s.startingBalance<=0)rejected='Change capital while flat and cover prior losses'
  else{
   const f=state.brain?.forward,delta=n-s.startingBalance
   if(f){f.deposits=(f.deposits||0)+Math.max(0,delta);f.withdrawals=(f.withdrawals||0)+Math.max(0,-delta)}
   s.balance+=delta;s.startingBalance=n;s.customCapital=true
  }
 }else if(action==='limits'){
  if(payload.mode===s.limits.name)rejected='Mode already active'
  else if(!configure(state,payload.mode,t))rejected='Choose Core, Fast or Max'
 }else if(action==='manual'){
  const old=s.manual.position
  rejected=!payload.order?'Missing order':manual(s,q,t,payload.order)
  if(!rejected)event(out,'manual',t,old?'close':'open',old?s.manual.trades[0]:s.manual.position)
 }else rejected='Unknown paper control'
 event(out,'P',t,rejected?'rejected':'control',{action,rejected,limits:s.limits,capital:s.startingBalance})
 log(s,t,rejected?'Rejected':'Control',rejected||action)
 return {out,rejected}
}
