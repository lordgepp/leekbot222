// Quote-based alternative exits. All rows stay outside the live account ledger.
const stops=[.5,.75,1,1.25,1.5,1.75,2],targets=[.5,.75,1,1.5,2,3,5]
const fee=.0005,slip=.0004
export function shadows(p){
 const atr=p.intel?.atr,frame=p.intel?.frames?.['15m']
 const structural=p.d>0?frame?.support:frame?.resistance
 const risk=atr?Math.min(1.5,Math.max(.5,100*atr/p.e)):null
 const plans=[...stops.map(sl=>['Stop '+sl*100+'%',sl,p.partialReturn||1]),...targets.map(tp=>['TP '+tp*100+'%',p.netStop,tp]),
  ['Trailing',p.netStop,Infinity],['Partial runner',p.netStop,.75],['15m trend',p.netStop,Infinity]]
 if(risk)plans.push(['ATR stop',risk,1],['Adaptive target',p.netStop,2*risk])
 if((p.e-structural)*p.d>0&&structural>0)plans.push(['Structure',50*Math.abs(structural/p.e-1),1])
 return {id:p.id,opened:p.opened,last:p.opened,d:p.d,e:p.e,size:p.size,margin:p.margin,next:p.nextFunding,
  cases:plans.flatMap(([name,sl,tp])=>['stop-only','isolated estimate'].map(model=>({name,model,sl,tp:Number.isFinite(tp)?tp:null,
   left:p.size,paid:-p.fees,peak:0,carry:0,...(sl*p.margin+p.fees>p.entryBalance?{why:'Insufficient equity'}:{})})))}
}
export function simulate(brain,q,packet,trend,t,emit){
 for(const job of brain.shadows??[]){
  const {id,d,e,opened,margin}=job,px=(d>0?q.bid:q.ask)*(1-d*slip)
  const funding=(packet.settlements||[]).filter(r=>r.at>job.last&&r.at<=t)
  const gap=t-job.last>18000||!job.next||job.next<=t&&!funding.some(r=>r.at===job.next)
  for(const r of job.cases){
   if(r.why)continue
   if(gap){r.why='Ambiguous data gap';continue}
   for(const f of funding){const amount=-d*r.left*q.mark*f.rate;r.paid+=amount;r.carry+=amount}
   const net=r.paid+r.left*((px-e)*d-fee*px),roe=net/margin
   r.peak=Math.max(r.peak,roe)
   const liq=r.model!=='stop-only'&&e/50+(q.mark-e)*d+r.carry/job.size<=q.mark*(.004+fee)
   const stop=r.partial?(px-e)*d<=0:roe<=-r.sl
   let why=liq?'Liquidation estimate':stop?'Stop':t-opened>=86400000?'24h limit':
    r.name==='Trailing'&&r.peak-roe>=.5?'Trailing exit':
    r.name==='15m trend'&&trend===-d?'Trend reversal':
    r.tp!==null&&roe>=r.tp?'Target':''
   if(!why)continue
   if(why==='Target'&&r.name==='Partial runner'&&!r.partial){
    const keep=Math.floor(job.size*25+1e-8)/100
    if(keep>0){r.paid+=(r.left-keep)*((px-e)*d-fee*px);r.left=keep;r.partial=true;r.tp=1.3125;continue}
   }
   Object.assign(r,{why,t,net,roe})
  }
  job.last=t;job.next=packet.nextFunding||job.next
  if(job.cases.every(r=>r.why)){
   job.done=true
   emit('counterfactual',{id,opened,results:job.cases.map(({name,model,why,t,net})=>({name,model,why,t,net}))})
  }
 }
 brain.shadows=(brain.shadows||[]).filter(x=>!x.done)
}
// Closed 15m windows with a 1h horizon. No intrabar execution assumption.
export function replayChunk(rows,until){
 const data=rows.filter(r=>r[0]+900000<=until).sort((a,b)=>a[0]-b[0])
 const buckets={},start=data[0]?.[0]
 for(let i=25;i+4<data.length;i++){
  const row=data[i],price=row[4],past=data.slice(i-25,i),future=data.slice(i+1,i+5)
  if(future[3][0]-past[0][0]!==29*900000)continue
  const momentum=Math.sign(price-past.at(-4)[4])
  if(!momentum)continue
  const high=Math.max(...past.map(x=>x[2])),low=Math.min(...past.map(x=>x[3]))
  const trend=Math.sign(price-past[0][4])
  const key=price>high||price<low?'Breakout':row[2]>high||row[3]<low?'Failed break':trend!==momentum?'Pullback':'Continuation'
  const r=buckets[key]??={n:0,positive:0,sum:0,both:0}
  const move=momentum*(future[3][4]/price-1)
  r.n++;r.sum+=move;r.positive+=+(move>0)
  r.both+=+future.some(x=>x[2]>=price*1.02&&x[3]<=price*.98)
 }
 return {buckets,start,end:data.at(-1)?.[0],done:data.length<500,next:data[29]?.[0]-1}
}
export function mergeChunk(brain,chunk){
 const r=brain.replay??={buckets:{},pages:0}
 if(r.done||chunk.start==null||r.start!=null&&chunk.start>=r.start)return false
 for(const [k,v] of Object.entries(chunk.buckets)){
  const a=r.buckets[k]??={n:0,sum:0,positive:0,both:0}
  for(const key of Object.keys(v))a[key]+=v[key]
 }
 Object.assign(r,{pages:r.pages+1,start:chunk.start,end:r.end??chunk.end,next:chunk.next,done:chunk.done})
 return true
}
