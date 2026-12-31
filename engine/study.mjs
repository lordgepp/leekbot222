import {variants,entryTests,stopTests,trendTests} from './experiments.mjs'
import {gates} from './intel.mjs'
import {arms} from './structure.mjs'
import {exitNames} from './exits.mjs'
export const names={P:'LeekBot',A:'0.8×',B:'1.0×',C:'1.2×',D:'Trend',E:'Pattern',F:'Acceleration',...variants,...entryTests,...stopTests,...trendTests,...gates,...arms,...exitNames}
const total=xs=>xs.reduce((x,y)=>x+y,0)
export function metrics(rows,base=2000){
 const net=rows.map(x=>x.net),wins=net.filter(x=>x>0),losses=net.filter(x=>x<0)
 let peak=base,equity=base,dd=0,streak=0,maxStreak=0
 const curve=[base],daily={},hours={},bySide={Long:0,Short:0}
 for(const r of rows){
  const day=new Date(r.exit).toISOString().slice(0,10),hr=new Date(r.opened).getUTCHours()
  daily[day]=(daily[day]||0)+r.net
  hours[hr]=(hours[hr]||0)+r.net
  bySide[r.d>0?'Long':'Short']+=r.net
  equity+=r.net;curve.push(equity);peak=Math.max(peak,equity);dd=Math.max(dd,(peak-equity)/peak)
  streak=r.net<0?streak+1:0;maxStreak=Math.max(streak,maxStreak)
 }
 const n=rows.length,mean=total(net)/(n||1),std=Math.sqrt(total(net.map(x=>(x-mean)**2))/Math.max(n-1,1))
 return {n,wins:wins.length,win:n?wins.length/n:null,net:total(net),pf:losses.length?total(wins)/-total(losses):null,dd,mean:n?mean:null,avgWin:wins.length?total(wins)/wins.length:null,avgLoss:losses.length?total(losses)/losses.length:null,maxStreak,fees:total(rows.map(x=>x.fees)),funding:total(rows.map(x=>x.funding||0)),riskAdjusted:std?mean/std:null,bySide,hours,curve,daily,gaps:rows.filter(x=>x.gap).length}
}
export function vector(a,market){
 return [a.d,Math.min(5,a.pace)/5,a.delta==null?0:a.delta/Math.max(1,market.observed),a.aligned/4,Math.min(1,market.spread/market.price*1000),Math.tanh(100*(a.candle.c/a.candle.o-1)),market.full?1:0,market.pattern?1:0]
}
// Freeze the training winner before touching the next chronological holdout.
// Only the research recommendation changes. The production trigger stays locked.
export function walk(study,history,now,ids=['A','B','C','D','E','F']){
 const valid=id=>history[id].filter(r=>!r.gap&&!r.fundingUnknown&&r.opened>study.cut&&r.exit<=now)
 const sets=Object.fromEntries(ids.map(k=>[k,valid(k)]))
 const min=study.challenger?30:60
 if(ids.some(k=>sets[k].length<min))return
 const scores=Object.fromEntries(ids.map(k=>[k,metrics(sets[k])]))
 const safe=k=>scores[k].dd<=.08&&scores[k].mean>0&&scores[k].riskAdjusted>0
 const record={t:now,start:study.cut,round:study.round++,count:Object.fromEntries(ids.map(k=>[k,scores[k].n]))}
 if(!study.challenger){
  study.challenger=ids.filter(safe).sort((a,b)=>scores[b].riskAdjusted-scores[a].riskAdjusted)[0]||null
  Object.assign(record,{phase:'train',candidate:study.challenger})
 }else{
  const k=study.challenger,live=study.current
  const passed=safe(k)&&scores[k].mean>scores[live].mean&&scores[k].dd<=Math.max(.02,scores[live].dd)&&scores[k].riskAdjusted>(scores[live].riskAdjusted??0)
  Object.assign(record,{phase:'holdout',candidate:k,passed,old:live,result:scores[k],baseline:scores[live]})
  if(passed){study.previous=live;study.current=k;study.changed=now}
  study.challenger=null
 }
 study.cut=now;return record
}
export function rollback(study,history,t){
 if(!study.previous)return
 const r=history[study.current].filter(x=>x.opened>study.changed&&!x.gap&&!x.fundingUnknown)
 if(!r.length)return
 const m=metrics(r)
 if(m.dd<.08&&(r.length<20||m.mean>=0))return
 const old=study.current
 study.current=study.previous;study.previous=null;study.cut=t;study.challenger=null
 return {phase:'rollback',t,old,current:study.current,dd:m.dd,mean:m.mean}
}
