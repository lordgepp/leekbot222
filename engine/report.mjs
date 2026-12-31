import {labels} from './capture.mjs'
import {gates,review} from './intel.mjs'
import {metrics} from './study.mjs'
import {exitReport} from './exits.mjs'
import {evidence} from './evidence.mjs'
function score(rows){
 const {n,win,net,mean,pf,dd,avgWin,avgLoss}=metrics(rows,rows[0]?.entryBalance||2000)
 return {n,win,net,mean,pf,dd,avgWin,avgLoss}
}
function groups(rows,key){
 return Object.entries(Object.groupBy(rows,key)).map(([name,list])=>({name,...score(list)}))
}
export function report(state,history,names){
 const b=state.brain,s=state.accounts.P,rows=history.P
 if(!b)return {pending:true}
 const windows=[10,25,50,100].map(n=>({n,ready:rows.length>=2*n,first:score(rows.slice(0,n)),last:score(rows.slice(-n))}))
 const accounts=Object.entries(state.accounts).map(([k,a])=>{
  const p=a.position,q=state.quote,px=p&&q?(p.d>0?q.bid:q.ask)*(1-p.d*.0004):null
  const net=p&&px&&Math.abs(q.ts-state.checked)<18000&&!state.error?p.gross+p.d*(px-p.e)*p.left-p.fees-px*p.left*.0005+(p.funding||0):null
  return {id:k,name:names[k],reason:a.reason,...score(history[k]),open:p&&{side:p.d,e:p.e,margin:p.margin,stop:p.stop,target:p.first?p.runner:p.tp,setup:p.setup,net}}
 })
 const reviews=rows.slice(-100).reverse().map(r=>review(r,rows.filter(a=>a.exit<r.opened)))
 const v=b.capture
 const capture=v&&{labels,active:v.jobs.filter(j=>j.tag==='Primary').map(j=>({id:j.id,entry:j.e,d:j.d,t:j.t,mode:j.mode,hold:!state.error&&state.checked-j.hold?.t<5000?j.hold:null,
  paths:j.paths.map(r=>({why:r.why,net:r.net,hit:r.hit,peak:r.peak,floor:r.floor,remaining:r.end?0:r.left/r.n}))})),live:!state.error&&state.checked-v.live?.t<5000?v.live:null,bins:v.bins,episodes:v.episodes,recent:v.recent,pending:v.jobs.length,excluded:v.excluded,skips:v.skips,errors:v.errors||0}
 return {sizing:b.sizing,filters:b.filters,capture,v32:evidence(state,history),exitLab:exitReport(state,history,metrics),structure:research(state,history,names),t:state.checked,version:state.version,started:b.started,policy:b.policy,mode:b.mode,active:s.position?.intel||null,
  reason:state.error||s.reason,current:state.error?null:b.current,open:s.position?.id,accounts,reviews,windows,
  diary:b.diary||{},decisions:b.decisions||0,signals:b.signals||0,
  missed:b.misses||0,latestMiss:b.lastMiss,latestScenario:b.lastScenario,watching:b.follow.length,replay:b.replay,
  versions:groups(rows,r=>r.version||'Legacy'),regimes:groups(rows,r=>r.intel?.regime||'Unknown'),
  calibration:groups(rows.filter(x=>x.intel&&!x.gap&&!x.fundingUnknown),r=>r.intel.score>=70?'70–100':'Below 70'),
  promotions:b.promotions||0,rollbacks:b.rollbacks||0,timeline:b.timeline,
  challengers:Object.entries(b.lab||{}).map(([id,x])=>({id,name:gates[id],phase:x.phase,round:x.round,...x.result}))}
}

import {arms} from './structure.mjs'
function research(state,history,names){
 const b=state.brain.structure
 if(!b)return null
 const mean=xs=>xs.length?xs.reduce((x,y)=>x+y,0)/xs.length:null
 const account=state.accounts.P
 const tests=['P','I0',...Object.keys(arms)].map(k=>{
  const a=state.accounts[k],rows=history[k].filter(x=>x.opened>=b.started)
  const clean=rows.filter(x=>!x.gap&&!x.fundingUnknown),p=a.position
  const paired=history.I0.filter(r=>r.opened>=b.started&&!r.gap&&!r.fundingUnknown&&!rows.some(x=>x.opened===r.opened)&&p?.opened!==r.opened)
  return {id:k,name:names[k],reason:a.reason,active:p?.thesis,status:p?.monitor?.status,blocked:b.skipped[k]?.n||0,
   missed:k==='P'||['ME','ML','MT'].includes(k)?paired.filter(r=>r.net>0).length:null,
   ...score(clean),excluded:rows.length-clean.length,perDay:clean.length*86400000/Math.max(86400000,state.checked-b.started),
   liq:clean.filter(x=>x.why==='Liquidation estimate').length,mfe:mean(clean.map(x=>x.mfe)),mae:mean(clean.map(x=>x.mae)),
   capture:mean(clean.filter(x=>x.mfe>0).map(x=>x.net/(x.e*x.size*x.mfe))),
   efficiency:mean(clean.filter(x=>x.mfe>x.mae).map(x=>x.mfe/(x.mfe-x.mae))),
   split:groups(clean,r=>r.thesis?.regime+' · '+r.thesis?.location+' · '+r.mode)}
 })
 return {tests,started:b.started,checks:state.error?{}:b.checks,market:state.error?null:b.market,location:state.error?null:b.location,
  preview:state.error?null:b.preview,original:account.position?.thesis,status:state.error?'Uncertain':account.position?.monitor?.status,
  management:account.position?.monitor,spread:state.error?null:state.market?.spread}
}
