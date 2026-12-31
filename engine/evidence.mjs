import {metrics,names} from './study.mjs'
import {diagnose} from './structure.mjs'
import {spec} from './forward.mjs'
const week=604800000,day=86400000,start=t=>Math.floor((t+3*day)/week)*week-3*day
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null
const clean=r=>!r.gap&&!r.fundingUnknown
const compact=rows=>{
 const {n,net,win,pf,dd,avgWin,avgLoss,mean,fees,funding}=metrics(rows,rows[0]?.entryBalance||2000)
 return {n,net,win,pf,dd,avgWin,avgLoss,mean,fees,funding,mfe:avg(rows.map(x=>x.mfe)),mae:avg(rows.map(x=>x.mae)),duration:avg(rows.map(x=>x.exit-x.opened)),capture:avg(rows.map(x=>x.path32?.capture).filter(Number.isFinite))}
}
export function track(p,q,t,final){
 if(!p?.path32)return
 const a=p.path32,fill=(p.d>0?q.bid:q.ask)*(1-p.d*.0004)
 const gross=p.gross+p.left*p.d*(fill-p.e)
 const n=final??(gross-p.fees-p.left*fill*.0005+(p.funding||0))
 if(a.last!=null&&t-a.last<=18000)a[a.net>0?'positiveMs':'negativeMs']+=t-a.last
 a.last=t;a.net=n
 if(a.peak==null||n>a.peak){a.peak=n;a.peakAt=t}
 a.grossPeak=Math.max(a.grossPeak??gross,gross)
 a.low=Math.min(a.low??n,n);a.giveback=a.peak-n;a.worst=Math.max(a.worst||0,a.giveback)
 a.capture=a.peak>0?n/a.peak:null
 a.roe=n/p.margin;a.peakReturn=a.peak/p.margin
 for(const k of [10,25,50,75,100,125,150,200,250,300,400,500,750,1000]){
  if(a.roe*100>=k)a.hits[k]??={t}
  else if(a.hits[k])a.hits[k].below??=t
 }
 if(final!=null||!a.points.length||t-a.points.at(-1)[0]>=a.interval){
  a.points.push([t,Math.round(n*10000)/10000])
  if(a.points.length>96){a.points=a.points.filter((x,i)=>i%2===0);a.interval*=2}
 }
}
export const newPath=()=>({points:[],interval:5000,hits:{},positiveMs:0,negativeMs:0})
export function context32(v,packet,t,hold=30000){
 const m=packet.micro,f=packet.frames||{},h=f['15m']
 const raw=m?.regime==='Trend'?(Math.abs(m.strength)>=1?'Strong ':'Moderate ')+(m.bias>0?'bullish':'bearish'):m?.regime==='Range'?'Neutral':'Uncertain'
 if(v.pending!==raw){v.pending=raw;v.since=t}
 if(!v.bias||v.bias==='Uncertain'||raw==='Uncertain'||t-v.since>=hold)v.bias=raw
 const frames={}
 for(const k of ['3m','5m','15m','30m','1H','4H','1Dutc','1Wutc'])frames[k]=f[k]?.d??null
 const structure=!m?.atr?'Uncertain':['Breakout','Failed breakout','Reversal','Consolidation'].includes(h?.regime)?h.regime:m.regime
 const flow=m?.fast?.ready?(m.fast.d===1?'Buy ':m.fast.d===-1?'Sell ':'')+m.fast.label:'Unknown'
 return {bias:v.bias,vol:m?.ratio>=2?'Extreme':m?.volatility||'Unknown',structure,flow,frames,atrPct:h?.atrPct,swing:h?.swing32}
}
export function grade(a,x,m,l,y,c,q,t,limits){
 if(!a?.d)return null
 const d=a.d,rev=y?.rotation,mem=x?.d===d?x.memory:null,atr=m?.atr
 const weights=[15,10,15,10,15,10,10,10,5]
 const names=['Trend','Regime','Location','Volume','Flow','Structure','Memory','Reward / risk','Execution']
 const ratios=[rev?l?+(l.trap===-d):null:x?.d===d?x.aligned/5:null,
 !atr?null:rev?+(m.regime==='Range'||c.structure==='Failed breakout'):+(m.bias===d),
 !l?null:rev?+(l.location==='Value edge'||!!l.rejection):1-Math.abs(l.near.z),
 a.pace/1.5,!m?.slow?.ready||!m.fast.ready?null:rev?+(l?.trap===-d):l?.sustained===d?1:m.fast.d===d&&m.fast.response>0?.5:0,
 !l?null:rev?+(l.signals.MS===d||l.signals.MF===d||l.signals.MR===d):+(l.signals.MC===d||l.signals.MP===d||m.bias===d&&y?.fits),
 mem?.n>=10?.5+mem.mean:null,
 y?.target&&limits?.stopMultiple?Math.max(0,d*(y.target.v-q.last)/q.last-.0018-(q.ask-q.bid)/q.last)*50/(limits.stopMultiple*3):null,
 !m?.depth||!atr?null:1-(q.ask-q.bid)/(.1*atr)-Math.abs(t-q.ts)/5000]
 let score=0,coverage=0
 const factors=names.map((name,i)=>{
  const value=Number.isFinite(ratios[i])?Math.round(weights[i]*Math.min(1,Math.max(0,ratios[i]))):null
  if(value!=null){coverage+=weights[i];score+=value}
  return [name,value,weights[i]]
 })
 return {at:t,score,coverage,factors,grade:['A+','A','A−','B+','B','B−','C','D','F'][[95,90,85,80,75,70,60,50,0].findIndex(x=>score>=x)]}
}
export function init32(t,s){
 return {started:t,jobs:[],completed:0,gaps:0,overflow:0,timing:{},models:{},trail:{},adapt:{},weeks:[],week:start(t),capital:s.startingBalance,cash:s.balance,missed:0}
}
function groups(rows,key){
 return Object.entries(Object.groupBy(rows,key)).map(([name,list])=>({name,...compact(list)}))
}
export function weekly(v,history,s,t,misses){
 const from=Math.max(v.started,v.week)
 const r=history.P.filter(x=>x.exit>=from&&x.exit<t)
 const stats=compact(r),adjustment=s.startingBalance-v.capital
 const tests=Object.entries(history).filter(([k])=>k!=='P').map(([k,a])=>[k,a.filter(x=>x.opened>=from&&x.exit<t&&clean(x))]).filter(([,a])=>a.length).map(([k,a])=>({id:k,...compact(a)})).sort((a,b)=>b.mean-a.mean)
 const setups=groups(r.filter(clean),x=>x.setup).sort((a,b)=>b.net-a.net)
 const loss=groups(r.filter(x=>x.net<0&&clean(x)),diagnose).filter(x=>x.n>1).sort((a,b)=>a.net-b.net)[0]
 const modes=Object.fromEntries(Object.entries(v.timing).filter(([k])=>k.startsWith('Mode ')).map(([k,a])=>[k,{n:a.n-(v.modeStart?.[k]?.n||0),net:a.net-(v.modeStart?.[k]?.net||0)}]))
 return {validated:(v.updates||[]).filter(x=>x.type==='promotion'&&x.t>=from&&x.t<t),from,to:t,opening:v.cash,deposits:v.deposits||0,withdrawals:v.withdrawals||0,capitalChange:adjustment,closing:v.cash+adjustment+stats.net,...stats,missed:misses-v.missed,
  ids:r.map(x=>x.id),best:setupName(setups[0]),worst:setupName(setups.at(-1)),repeatedLoss:loss||null,
  bestResearch:tests.find(x=>x.n>=30)||null,worstResearch:tests.filter(x=>x.n>=30).at(-1)||null,modes,
  next:loss?'Review repeated '+loss.name:'Collect independent examples before changing rules',testing:'Timing, retention, quality and execution stress'}
}
const setupName=x=>x?{name:x.name,n:x.n,net:x.net}:null
export function roll(v,h,s,t,b,emit){
 if(v.week===start(t))return
 const row=weekly(v,h,s,v.week+week,b.misses||0)
 v.weeks.unshift(row);v.weeks.length=Math.min(v.weeks.length,52)
 emit('week',row)
 v.deposits=v.withdrawals=0;v.cash=s.balance;v.capital=s.startingBalance;v.week=start(t);v.missed=b.misses||0
 v.modeStart=structuredClone(v.timing)
}
function tags(x,prev){
 const labels=[],c=x.context32,y=x.thesis
 if(y?.zone&&Math.abs(y.zone.z)<=.3&&((x.d===1&&/high|resistance/i.test(y.zone.name))||(x.d===-1&&/low|support/i.test(y.zone.name))))labels.push('Into opposing structure')
 if(prev?.net<0&&x.d===prev.d&&Math.abs(x.e-prev.e)<(y?.atr||0)*.5)labels.push('Retry near prior loss')
 if(x.quality32?.coverage<65)labels.push('Thin evidence')
 if(x.intel?.regime==='Failed breakout')labels.push('Failed breakout')
 if(prev?.net<0&&x.opened-prev.exit<180000)labels.push('Rapid retry after loss')
 if(x.intel?.zone?.count)labels.push('Repeated loss zone')
 if(c?.flow.includes('exhaustion'))labels.push('Fading initiative')
 if(c?.flow.includes('absorption'))labels.push('Possible absorption')
 if(c?.structure==='Transition')labels.push('Regime transition')
 if(y?.location==='Outside value')labels.push('Outside value')
 if(x.market?.spread/x.e>.0005)labels.push('Wide spread')
 if(x.path32?.peak>0&&x.path32.capture<.3)labels.push('Low profit retention')
 if(x.path32?.peakReturn>=1&&x.net<0)labels.push('Profit reversed')
 return labels
}
export function lossScreens(history,p){
 const rows=history.filter(x=>x.exit<p.opened&&clean(x)),prev=rows.at(-1)
 const retry=prev?.net<0&&p.opened-prev.exit<3600000
 const streak=retry&&rows.at(-2)?.net<0
 const m=p.intel?.memory
 return {
  'Normalize volatility':!retry||p.context32.vol!=='Extreme',
  'Weak cluster':!(m?.n>=30&&m.mean<0),
  'After two losses':!streak||p.quality32?.score>=80,
  'Require evidence':!(m?.n>=10&&m.mean<=0&&p.quality32?.score<85),
  'Confirmed pressure':!retry||p.thesis?.support?.includes('60s initiative')===true
 }
}
export function evidence(state,h){
 const b=state.brain,v=b.forward
 if(!v)return null
 const s=state.accounts.P,rows=h.P.filter(x=>x.quality32&&clean(x))
 const tests=[0,60,70,80,85,90,95].map(k=>{
  const pass=rows.filter(x=>x.quality32.score>=k)
  const r=compact(pass)
  return {k,...r,missed:rows.filter(x=>x.quality32.score<k&&x.net>0).length,opportunities:rows.length,per:rows.length?r.net/rows.length:null}
 })
 const screens=Object.keys(rows.find(x=>x.screens32)?.screens32||{}).map(name=>{
  const rs=rows.filter(x=>x.screens32),pass=rs.filter(x=>x.screens32[name])
  return {name,...compact(pass),lift:rs.length?(compact(pass).net-compact(rs).net)/rs.length:null}
 })
 const clusters={}
 for(const [i,x] of rows.entries())for(const tag of tags(x,rows[i-1])){
  const list=clusters[tag]??=[]
  if(!list.length||x.opened-list.at(-1).exit>3600000)list.push(x)
 }
 const lessons=Object.entries(clusters).map(([tag,list])=>{
  const idea=tag.includes('retention')||tag.includes('reversed')?'Milestone protection':tag.includes('retry')||tag.includes('zone')?'Retry cooldown':'Delayed confirmation'
  const avoid=tag.includes('retention')||tag.includes('reversed')?null:-list.reduce((a,r)=>a+r.net,0)
  return {tag,idea,avoid,first:list[0].exit,ids:list.slice(-10).map(x=>x.id),losses:list.filter(x=>x.net<0).length,...compact(list),
   status:list.length<5?'Observing':'Testing',confidence:list.length<30?'Insufficient evidence':'Descriptive only'}
 })
 const records=Object.entries(h).flatMap(([k,rs])=>rs.slice(-150).filter(r=>r.context32&&clean(r)).map(r=>[k,r.mode,r.d,r.context32.structure,r.version,r.exit,r.net,r.mfe,r.mae,r.exit-r.opened,r.context32.frames,r.entryBalance,r.opened]))
 const candidates=Object.entries(h).flatMap(([id,list])=>{
  const matches=list.filter(r=>r.context32?.structure===v.current.structure&&r.mode===s.limits.name&&clean(r)&&r.exit<state.checked)
  const independent=[]
  for(const x of matches)if(!independent.length||x.opened>=independent.at(-1).exit+3600000)independent.push(x)
  if(independent.length<30)return []
  const half=Math.floor(independent.length/2),first=compact(independent.slice(0,half)),last=compact(independent.slice(half))
  return first.mean>0&&last.mean>0&&last.dd<=.08?[{id,n:independent.length,mean:last.mean}]:[]
 }).sort((x,y)=>y.mean-x.mean)
 const current=s.position||h.P.findLast(x=>x.path32)
 const journey=current?.path32?{id:current.id,open:!!s.position,stop:current.stop,left:current.left,first:current.first,margin:current.margin,gap:current.gap||current.fundingUnknown,...current.path32}:null
 return {screens,updates:v.updates||[],recommendation:candidates[0]||null,started:v.started,tests,calibration:groups(rows,r=>r.quality32.grade),lessons,records:records.sort((a,b)=>a[5]-b[5]).slice(-1500),
  context:state.error?null:v.current,grade:state.error?null:v.grade,journey,active:v.jobs.length,completed:v.completed,overflow:v.overflow,gaps:v.gaps,
  timing:v.timing,models:v.models,trail:v.trail,spec,weeks:[weekly(v,h,s,state.checked+1,b.misses||0),...v.weeks],labels:names}
}
