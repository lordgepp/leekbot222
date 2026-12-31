import {gates,review} from './intel.mjs'
import {metrics} from './study.mjs'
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
 return {t:state.checked,version:state.version,started:b.started,policy:b.policy,mode:b.mode,active:s.position?.intel||null,
  reason:state.error||s.reason,current:state.error?null:b.current,open:s.position?.id,accounts,reviews,windows,
  diary:b.diary||{},decisions:b.decisions||0,signals:b.signals||0,
  missed:b.misses||0,latestMiss:b.lastMiss,latestScenario:b.lastScenario,watching:b.follow.length,replay:b.replay,
  versions:groups(rows,r=>r.version||'Legacy'),regimes:groups(rows,r=>r.intel?.regime||'Unknown'),
  calibration:groups(rows.filter(x=>x.intel&&!x.gap&&!x.fundingUnknown),r=>r.intel.score>=70?'70–100':'Below 70'),
  promotions:b.promotions||0,rollbacks:b.rollbacks||0,timeline:b.timeline,
  challengers:Object.entries(b.lab||{}).map(([id,x])=>({id,name:gates[id],phase:x.phase,round:x.round,...x.result}))}
}
