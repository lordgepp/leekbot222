// All chart navigation is UTC and only reads completed price bars.
(()=>{
const by=id=>document.getElementById(id), bar=by('resolution'), D=86400000
const steps={'1m':60000,'15m':900000,'30m':1800000,'1H':3600000,'1Dutc':D}
const utc=t=>new Date(t).toISOString().slice(0,16),display=t=>utc(t).replace('T',' ')
const num=(v,n=2)=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:n,minimumFractionDigits:n}):'—'
let meta={},data=[],target=0,seq=0,syncing=false,visible=[],viewEnd=0
const cv=by('pastChart')
async function query(path,options={}){
 const r=await fetch('/archive'+path,{cache:'no-store',signal:AbortSignal.timeout(30000),...options})
 if(!r.ok)throw Error('Archive unavailable')
 return r.json()
}
function info(){
 const m=meta[bar.value]
 by('historyCount').textContent=m?num(m.n,0)+' bars · '+display(m.start)+' to '+display(m.end)+' UTC':'Backfill in progress'
 if(m){
 by('jump').min=utc(m.start);by('jump').max=utc(m.end)
 by('scrub').max=m.n-1
 }
}
function inspect(){
 if(!data.length)return
 const i=data.findIndex(r=>r[0]===target)
 if(i<0)return
 const [t,o,h,l,c,v]=data[i]
 const prev=data.slice(Math.max(0,i-20),i),avg=prev.length===20?prev.reduce((s,x)=>s+x[5],0)/20:0
 by('barRead').textContent=display(t)+' UTC · '+(c>=o?'+':'')+num((c/o-1)*100)+'%'
 by('candleInfo').innerHTML=[['Open',num(o)],['High',num(h)],['Low',num(l)],['Close',num(c)],['Contracts',num(v,0)],['Volume / prior 20',avg?num(v/avg)+'×':'—']].map(([a,b])=>'<span>'+a+'<b>'+b+'</b></span>').join('')
 by('jump').value=utc(t);by('scrub').value=(t-meta[bar.value].start)/steps[bar.value]
 by('previous').disabled=t<=meta[bar.value].start;by('nextBar').disabled=t>=meta[bar.value].end
 by('context').textContent=prev.length===20?'Prior 20 bars · Low '+num(Math.min(...prev.map(r=>r[3])))+'   /   High '+num(Math.max(...prev.map(r=>r[2]))) : 'Fewer than 20 earlier candles at this date.'
 drawHistory()
}
function drawHistory(){
 if(!data.length||!cv.clientWidth)return
 const w=cv.clientWidth,h=cv.clientHeight,dpr=window.devicePixelRatio||1,ctx=cv.getContext('2d')
 cv.width=w*dpr;cv.height=h*dpr;ctx.scale(dpr,dpr)
 const i=data.findIndex(r=>r[0]===target)
 const count=w<520?32:76
 const end=Math.min(data.length,Math.max(count,i+Math.floor(count*.25)+1))
 visible=data.slice(Math.max(0,end-count),end)
 const dx=(w-66)/visible.length
 const high=Math.max(...visible.map(x=>x[2])),low=Math.min(...visible.map(x=>x[3])),vmax=Math.max(1,...visible.map(x=>x[5]))
 const y=n=>16+(high-n)/(high-low||1)*(h-107)
 ctx.font='12px monospace'
 for(let j=0;j<=4;j++){
  let px=low+(high-low)*j/4
  ctx.fillStyle='#25364b';ctx.fillRect(0,y(px),w-65,1);ctx.fillStyle='#adbed0';ctx.fillText(num(px),w-61,y(px)+4)
 }
 visible.forEach(([t,o,hi,lo,c,v],k)=>{
  const x=(k+.5)*dx
  if(t===target){ctx.fillStyle='#ecba632b';ctx.fillRect(k*dx,0,dx,h-24);ctx.fillStyle='#ecba63';ctx.fillRect(x,0,1,h-24)}
  ctx.fillStyle=c>=o?'#63e4bf':'#ff828f';ctx.fillRect(x,y(hi),1,Math.max(1,y(lo)-y(hi)))
  ctx.fillRect(x-.32*dx,Math.min(y(c),y(o)),.64*dx,Math.max(1,Math.abs(y(c)-y(o))))
  ctx.globalAlpha=.6;ctx.fillRect(x-.32*dx,h-25,.64*dx,-48*v/vmax);ctx.globalAlpha=1
  if(k%Math.ceil(visible.length/(w<520?2:5))===0){
   ctx.fillStyle='#a6b3c7';ctx.fillText(display(t).slice(5,steps[bar.value]>=D?10:16),k*dx,h-5)
  }
 })
}
async function go(time,force=false){
 const m=meta[bar.value],step=steps[bar.value],id=++seq
 info()
 if(!m){data=[];cv.width=cv.width;by('barRead').textContent='No stored candles yet';by('candleInfo').innerHTML='';by('context').textContent='';return}
 const t=Math.max(m.start,Math.min(m.end,Math.floor(time/step)*step))
 try{
  if(force||!data.length||t<data[0][0]+80*step||t>data.at(-1)[0]-24*step){
   by('barRead').textContent='Loading candles…'
   const end=Math.min(m.end,t+100*step)
   const r=await query('?bar='+bar.value+'&end='+end+'&n=400')
   if(id!==seq)return
   if(!r.some(a=>a[0]===t)||r.some((x,i)=>i&&x[0]!==r[i-1][0]+step))throw Error('Missing bar')
   data=r;viewEnd=end
  }
  target=t;inspect()
 }catch{if(id===seq)by('barRead').textContent='Could not load this date. Try again.'}
}
let lastComparison=0
async function comparison(){
 const m=meta['15m']
 if(!m||m.end===lastComparison)return
 const bars=await query('?bar=15m&end='+m.end+'&n=673')
 if(bars.length!==673||bars.at(-1)[0]!==m.end)return
 const latest=bars.pop(),prior=bars.map(x=>x[5]).sort((a,b)=>a-b)
 const pct=100*prior.filter(v=>v<latest[5]).length/prior.length
 const low=Math.min(...bars.map(x=>x[3])),high=Math.max(...bars.map(x=>x[2]))
 by('weekContext').textContent='At '+display(m.end)+' UTC, 15m volume exceeded '+num(pct,1)+'% of the prior 672 bars. The preceding seven days traded between '+num(low)+' and '+num(high)+' USDT.'
 lastComparison=m.end
}
async function refresh(){
 const list=await query('')
 meta=Object.fromEntries(list.map(x=>[x.bar,x]))
 info()
}
async function sync(){
 if(syncing)return
 syncing=true
 try{
 await refresh()
 comparison().catch(()=>{})
 if(!data.length)await go(Date.now(),true)
 for(const k of ['15m','1H','30m','1Dutc','1m']){
  if(!meta[k])continue
  const step=steps[k],end=Math.floor(Date.now()/step)*step
  let start=meta[k].end+step
  for(let p=0;start<end&&p<12;p++){
   try{
    const limit=Math.min(300,(end-start)/step)
    const source=await publicData('market/history-candles',{bar:k,after:start+limit*step,limit})
    const rows=source.filter(x=>x[8]==='1'&&+x[0]>=start&&+x[0]<end).map(x=>x.slice(0,6).map(Number)).sort((x,y)=>x[0]-y[0])
    if(!rows.length||rows[0][0]!==start)break
    const res=await query('?bar='+k,{method:'POST',headers:{'X-ZEC':'paper'},body:JSON.stringify(rows)})
    if(!res.appended)break
    start+=res.appended*step
    await new Promise(done=>setTimeout(done,450))
   }catch{break}
  }
 }
 const wasLatest=target===meta[bar.value]?.end
 await refresh()
 comparison().catch(()=>{})
 if(wasLatest&&target!==meta[bar.value]?.end)await go(Date.now(),true)
 }catch{by('historyCount').textContent='Archive unavailable · retrying'}
 finally{syncing=false}
}
bar.onchange=()=>go(target||Date.now(),true)
by('findBar').onclick=()=>{if(by('jump').value)go(Date.parse(by('jump').value+'Z'))}
by('previous').onclick=()=>go(target-steps[bar.value])
by('nextBar').onclick=()=>go(target+steps[bar.value])
by('firstBar').onclick=()=>go(0)
by('lastBar').onclick=()=>go(Date.now(),true)
by('scrub').oninput=()=>{if(meta[bar.value])by('barRead').textContent=display(meta[bar.value].start+steps[bar.value]*Number(by('scrub').value))+' UTC'}
by('scrub').onchange=()=>{if(meta[bar.value])go(meta[bar.value].start+steps[bar.value]*Number(by('scrub').value))}
cv.onclick=e=>{const x=visible[Math.floor(e.offsetX*visible.length/(cv.clientWidth-66))];if(x)go(x[0])}
by('csvWindow').onclick=()=>{
 if(!data.length)return
 const csv='time_utc,open,high,low,close,volume_contracts\n'+data.map(([t,...row])=>[new Date(t).toISOString(),...row].join(',')).join('\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='ZEC-'+bar.value+'-'+viewEnd+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}
window.addEventListener('resize',drawHistory)
by('historyPanel').ontoggle=()=>{if(by('historyPanel').open){drawHistory();sync()}}
setTimeout(sync,1500);setInterval(sync,65000)
})()
