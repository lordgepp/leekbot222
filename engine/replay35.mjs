import fs from 'node:fs'
const {trendFeature,pullbackRule}=await import(process.cwd()+'/engine/experiments.mjs')
const {plan}=await import(process.cwd()+'/worker/index.js')
const {presets}=await import(process.cwd()+'/engine/core.mjs')
const dir=process.argv[2]+'/'
const rows=fs.readdirSync(dir).flatMap(n=>{try{return JSON.parse(fs.readFileSync(dir+n))}catch{return []}}).sort((a,b)=>a[0]-b[0])
const end=rows.at(-1)[0]+60000,start=end-14*864e5
console.log(rows.length,new Date(start),new Date(end),rows.filter((r,i)=>i&&rows[i-1][0]+60000!==r[0]).map(r=>r[0]).slice(0,10))
if(rows.length<24000||rows.some(([t],i)=>i&&rows[i-1][0]+60000!==t))throw Error('Need contiguous 1m candles and warmup')
const frames=[3,5,15,30,60].map(minutes=>({minutes,bars:[],buf:[],d:null}))
const modes=presets.map(mode=>({mode,trades:[]}))
const opportunity={flat:0,same:0,opposite:0}
for(const [i,[t,o,h,l,c,v]] of rows.entries()){
 const day=Math.floor((t-start)/864e5)
 for(const m of modes){
  const p=m.p
  if(!p)continue
  const {stop,tp,d}=p
  if(d>0?l<=stop:h>=stop)p.result=-1
  else if(d>0?h>=tp:l<=tp)p.result=3
  if(p.result){p.exit=i;m.p=null}
 }
 const z=frames[2]
 for(const f of frames){
  const ms=f.minutes*60000
  if(t%ms===0)f.buf=[]
  f.buf.push({t,o,h,l,c,v})
  if((t+60000)%ms===0){
   if(f.buf.length!==f.minutes){f.bars=[];f.d=null;continue}
   const bar={o:f.buf[0].o,c,h:Math.max(...f.buf.map(x=>x.h)),l:Math.min(...f.buf.map(x=>x.l)),v:f.buf.reduce((x,b)=>x+b.v,0)}
   f.bars.push(bar);if(f.bars.length>60)f.bars.shift()
   if(f.bars.length===60){f.d=trendFeature(f.bars).d;f.body=c-bar.o}
  }
 }
 if(day<0||z.buf.length===15||frames.some(x=>x.d==null))continue
 const pace=z.buf.reduce((s,r)=>s+r.v,0)*15/z.buf.length/(z.bars.slice(-20).reduce((s,r)=>s+r.v,0)/20)
 if(pace<1)continue
 const d=Math.sign(c-o)
 if(!d)continue
 if(pullbackRule(frames,{d,recovery:{move:c-o}}).reason){
  if(frames.slice(3).every(z=>z.d===d)&&rows.slice(i-25,i).every(r=>d*(c-r[d>0?2:3])>0)){
   const p=modes[0].p
   opportunity[!p?'flat':p.d===d?'same':'opposite']++
  }
  continue
 }
 for(const m of modes){
  if(m.p)continue
  m.p=plan({d,full3R:true,arm:'P'},{bid:c-.005,ask:c+.005},0,{...m.mode,balance:2000})
  m.p.i=i;m.trades.push(m.p)
 }
}
console.log('Breakout minutes',opportunity)
for(const {mode,trades} of modes){
 const wins=trades.filter(p=>p.result===3),stops=trades.filter(p=>p.result===-1)
 const complete=p=>p.exit+60<rows.length
 const results=wins.filter(complete).map(p=>{
  const future=rows.slice(p.exit+1,p.exit+61)
  const extra=x=>p.d*(x-p.tp)*p.size/p.plannedLoss
  const best=Math.max(0,...future.map(r=>extra(r[p.d>0?2:3])))
  const delta=extra(future.at(-1)[4])
  const blocked=trades.some(x=>x.i>=p.exit&&x.i<p.exit+60)
  return {best,delta,blocked}
 })
 const avg=k=>results.reduce((s,x)=>s+x[k],0)/results.length
 console.log(mode.name,{entries:trades.length,wins:wins.length,stops:stops.length,followed:results.length,
  meanPeakR:avg('best'),mean60mR:avg('delta'),aboveAt60:results.filter(x=>x.delta>0).length,
  blocked:results.filter(x=>x.blocked).length,stopRecovery:stops.filter(complete).filter(p=>rows.slice(p.exit+1,p.exit+61).some(r=>p.d*(r[p.d>0?2:3]-p.tp)>=0)).length,stopsFollowed:stops.filter(complete).length})
}
// Diagnostic only. Trade highs/lows substitute for unavailable historical marks.
for(const {mode,trades} of modes){
 let breached=0,winners=0
 for(const p of trades){
  const threshold=p.e*(p.d+.0005-1/50)/(p.d-.004-.0005)
  const crossed=rows.slice(p.i+1,(p.exit??rows.length-1)+1).some(r=>(r[p.d>0?3:2]-threshold)*p.d<=0)
  if(crossed){breached++;if(p.result===3)winners++}
 }
 console.log(mode.name,{breached,winnersAtRisk:winners})
}
