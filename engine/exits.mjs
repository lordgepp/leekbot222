// Independent forward accounts. No path to gate promotion or owner settings.
export const exits={
 TP0:['Control','Original mode rules'],
 TP1:['Balanced','Half at +100%, rest +300%'],
 TP2:['Aggressive','Half at +150%, rest +400%'],
 TP3:['Trend rider','Quarter at +100%, rest +500%'],
 TP4:['Flow trail','25–75% at 1R, trail by 1R'],
 TP5:['Full 3R','All at 3R'],
 TP6:['Risk scaled','Half at 1R, rest 3R']
}
export const exitNames=Object.fromEntries(Object.entries(exits).map(([id,[name]])=>[id,'TP · '+name]))
export function setExit(p,k){
 if(!exits[k])return
 p.experiment=k
 if(k==='TP0')return
 const r=p.netStop
 const [first,last,fraction]={
  TP1:[1,3,.5],TP2:[1.5,4,.5],TP3:[1,5,.25],TP4:[r,null,.5],TP5:[3*r,3*r,1],TP6:[r,3*r,.5]
 }[k]
 p.exitRule={first,last,fraction}
 p.partialReturn=first
 updateExit(p,null,null)
}
// Invert the same taker fees and slippage as the simulator, per remaining ZEC.
export function updateExit(p,q,flow){
 const rule=p.exitRule
 if(!rule)return
 const d=p.d,carry=p.fundingAtPartial??(p.funding||0)
 const credit=carry/p.size+((p.funding||0)-carry)/p.left
 const level=r=>(p.e*(d+.0005+r/50)-credit)/((d-.0005)*(1-d*.0004))
 if(!p.first)p.tp=level(rule.first)
 p.runner=rule.last==null?null:level(rule.last)
 if(p.experiment==='TP4'&&!p.first){
  rule.fraction=flow===d?.25:flow===-d?.75:.5
  rule.flow=flow??null
 }
 if(!p.first)return
 const better=(a,b)=>d>0?Math.max(a,b):Math.min(a,b)
 p.stop=better(p.stop,level(0))
 if(rule.last==null&&q){
  const price=d>0?q.bid:q.ask
  p.bestQuote=better(p.bestQuote??price,price)
  p.stop=better(p.stop,p.bestQuote-d*p.netStop*p.e/50)
 }
}
export function exitReport(state,history,metrics){
 const started=state.brain.exitStarted
 if(!started)return null
 const clean=r=>r.opened>=started&&!r.gap&&!r.fundingUnknown
 const key=r=>[r.opened,r.entryQuote?.ts,r.d,r.e,r.mode,r.intel?.policy].join('/')
 const control=new Map(history.TP0.filter(clean).map(r=>[key(r),r]))
 return {started,rows:Object.entries(exits).map(([k,[name,rule]])=>{
  const a=state.accounts[k],p=a.position,rows=history[k].filter(clean)
  const {n,net,mean,win,pf,dd}=metrics(rows,2000)
  const matches=rows.filter(x=>control.has(key(x)))
  const delta=matches.reduce((v,r)=>{
   const ref=control.get(key(r))
   return v+r.net/r.plannedLoss-ref.net/ref.plannedLoss
  },0)
  return {k,name,rule,n,net,mean,win,pf,dd,balance:a.balance,excluded:history[k].length-n,reason:a.reason,
   matched:matches.length,lift:matches.length?delta/matches.length:null,
   partial:rows.filter(x=>x.first).length,runner:rows.filter(x=>x.why==='Runner').length,
   open:p?{side:p.d,mode:p.mode,stop:p.stop,target:p.first?p.runner:p.tp,left:p.left,first:p.first}:null}
 })}
}
