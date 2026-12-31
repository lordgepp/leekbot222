;(()=>{
 const tabs=['Overview','Live decision','Memory bank','Mistake journal','Missed moves','Evolution','Timeline','Performance']
 let index=0,data,busy=false
 const esc=x=>String(x??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const num=x=>Number.isFinite(x)?fmt(x):'—',pc=x=>Number.isFinite(x)?fmt(100*x,1)+'%':'—'
 const tbl=(head,rows)=>'<div class=brainTable><table><thead><tr>'+head.split('|').map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(rows.length?'':'<p>No observations yet.</p>')
 const cards=items=>'<div class=brainCards>'+items.map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div>'
 const title=x=>'<h4>'+esc(x)+'</h4>'
 const scores=xs=>tbl('Group|Closed|Win rate|Net USDT|Mean|PF|Max DD|Avg win|Avg loss',xs.map(x=>[x.name,x.n,pc(x.win),num(x.net),num(x.mean),num(x.pf),pc(x.dd),num(x.avgWin),num(x.avgLoss)]))
 function draw(){
  const s=data
  if(!s||s.pending)return
  const a=s.current,m=a?.memory,base=s.accounts.find(r=>r.id==='P'),replay=Object.entries(s.replay?.buckets||{})
  let h=''
  if(index===0){
   h=cards([['Signal checks',s.decisions||0],['1× bars observed',s.signals||0],['Primary closes',base.n],['Research accounts',s.accounts.length-1],['Active filter',s.policy==='I0'?'Baseline':s.policy],['Promotions / rollbacks',s.promotions+' / '+s.rollbacks]])+
   '<p>Live paper trading · '+esc(s.version)+' · '+esc(s.mode)+'. Quality scores run in shadow mode. Only validated entry filters can affect new trades.</p>'+
   title('Historical replay · '+(s.replay?.done?'archive boundary reached':(s.replay?.pages||0)+' batches'))+
   '<p>Closed 15m candles, measured one hour forward in the direction of prior momentum. Overlapping price observations, excluding fees. Separate from paper results.</p>'+
   tbl('Pattern|Windows|Favorable|Mean move|Wide bars¹',replay.map(([k,x])=>[k,x.n,pc(x.positive/x.n),pc(x.sum/x.n),x.both]))+'<small>¹ A future bar touched both ±2% levels. Order unknown.</small>'+
   title('Research positions · estimated net USDT')+tbl('Account|Side|Entry|Margin|Stop|Target|P&L|Source',s.accounts.filter(x=>x.id!=='P'&&x.open).map(x=>[x.id+' · '+x.name,direction(x.open.side),num(x.open.e),num(x.open.margin),num(x.open.stop),num(x.open.target),num(x.open.net),x.open.setup]))
  }else if(index===1){
   h=title(s.open?'Current market · position already open':'Entry assessment')+'<p>'+esc(s.reason)+'</p>'
   if(a)h+=cards([['Signal',a.d?direction(a.d):'Flat'],['Regime',a.regime],['Quality / 100',a.score],['Evidence',m.evidence]])+
    '<p>'+esc(a.source)+' · '+num(a.pace)+'× pace · '+a.aligned+'/5 aligned · '+esc(a.volatility)+' volatility. Score is a research measure, not a win probability.</p>'+
    tbl('Factor|Points',Object.entries(a.parts))+title('Retry check')+'<p>'+a.zone.count+' nearby losses in two hours · '+(a.zone.reclaimed?'Level reclaimed':a.zone.blocked?'Research zone flagged':'No active zone')+' · radius '+num(a.zone.width)+' USDT</p>'
   else h+='<p>Waiting for verified market inputs.</p>'
   if(s.open)h+=title('Snapshot at entry')+'<p>'+(s.active?esc(s.active.policy)+' · '+esc(s.active.regime)+' · quality '+s.active.score:'This trade predates the intelligence release.')+'</p>'
  }else if(index===2){
   if(m)h=cards([['Raw matches',m.raw],['Separated clusters¹',m.clusters],['Compatible',m.n],['Tight matches',m.strict]])+
    '<p>¹ One-hour separation is an estimate. Only compatible closes count toward statistics. Legacy examples are context only.</p>'+
    tbl('Earlier entry|Distance|Compatible|Exit|Net USDT',m.examples.map(x=>[dt(x.t),fmt(x.dist,3),x.compatible?'Yes':'Legacy / other mode',x.why,num(x.net)]))+
    title('Compatible returns on margin')+tbl('Win rate|Mean|Winner|Loser|MFE price|MAE price|Observed range',[[pc(m.win),pc(m.mean),pc(m.winner),pc(m.loser),pc(m.mfe),pc(m.mae),m.range?m.range.map(pc).join(' to '):'—']])
   h+=title('Performance by regime')+scores(s.regimes)
  }else if(index===3){
   h=title('Primary trade reviews · hypotheses, not proven causes')+tbl('Closed|Side|Entry|Net|Finding|Earlier failures|Confidence|Next test|MFE|MAE',s.reviews.map(x=>[dt(x.t),direction(x.side),num(x.entry),num(x.net),x.reason,x.previousFailures,x.confidence,x.next,pc(x.mfe),pc(x.mae)]))+
   title('Alternative exits · excluded from balances')+'<p>'+s.watching+' post-exit studies active. Only trades opened after release get complete quote simulations.</p>'
   h+=title('After the exit · primary trades')+'<p>Price moves in the original direction, measured from the exit fill using complete one-minute candles starting at the next minute boundary. Target touches do not prove an executable fill.</p>'
   for(const r of s.reviews){
    const diary=s.diary?.[r.id]
    if(!diary?.results.length)continue
    h+='<details><summary>'+esc(dt(r.t)+' · '+direction(r.side)+' · '+r.why)+' · '+diary.through+' min tracked</summary>'+tbl('Minutes|Close|Move|Best|Worst|Target touched',diary.results.map(x=>[x.m,num(x.close),pc(x.move),pc(x.best),pc(x.worst),x.target?'Yes':'No']))+'</details>'
   }
   if(s.latestScenario)h+=tbl('Plan|Simulation|Result|Est. USDT',s.latestScenario.results.map(r=>[r.name,r.model,r.why,num(r.net)]))
  }else if(index===4){
   const w=s.latestMiss
   h=title(s.missed+' moves recorded while flat')+'<p>Absolute movement of at least 1.5% within an hour while flat. Executability is unverified. No hypothetical profit credited.</p>'
   if(w)h+=tbl('Last move|From|To|Price move|Adverse|Initial blocker|Final blocker',[[dt(w.end),num(w.price),num(w.close),pc(w.change),pc(w.adverse),w.reason,w.block]])
  }else if(index===5){
   h=title('Active entry filter · '+s.policy)+'<p>I0 is the unrestricted retry control. Each challenger needs 60 clean paired UTC days for training and 30 fresh days for validation, plus at least as many trades per arm. IC remains shadow-only.</p>'+
    tbl('Experiment|Phase|Days|Needed|Mean daily lift|DD|Cycle',s.challengers.map(x=>[x.id+' · '+x.name,x.phase,x.n??0,x.min??(x.phase==='train'?60:30),pc(x.lift),pc(x.arm?.dd),x.round]))
  }else if(index===6){
   h=title('Most recent recorded events')+s.timeline.map(e=>'<details><summary>'+esc(dt(e.t)+' · '+e.type+' · '+(e.value.reason||e.value.id||e.value.to||''))+'</summary><pre>'+esc(JSON.stringify(e.value,null,2))+'</pre></details>').join('')
  }else{
   h=title('First vs latest · non-overlapping groups')+s.windows.map(w=>w.ready?scores([{...w.first,name:'First '+w.n},{...w.last,name:'Latest '+w.n}]):'<p>'+w.n+' vs '+w.n+' · need '+(2*w.n-base.n)+' more closes</p>').join('')+
   title('Primary strategy versions')+scores(s.versions)+title('Primary quality score · forward evidence')+scores(s.calibration)
  }
  const el=$('brainBody'),scroll=[...el.querySelectorAll('.brainTable')].map(x=>x.scrollLeft)
  if(el.querySelector('details[open]'))return
  el.innerHTML=h
  el.querySelectorAll('.brainTable').forEach((x,i)=>x.scrollLeft=scroll[i]||0)
 }
 const nav=$('brainNav')
 tabs.forEach((name,i)=>{const b=document.createElement('button');b.textContent=name;b.setAttribute('aria-pressed',i===0)
 b.onclick=()=>{index=i;[...nav.children].forEach((n,j)=>n.setAttribute('aria-pressed',i===j));$('brainBody').innerHTML='';draw()};nav.append(b)})
 $('brainLink').onclick=()=>$('brain').scrollIntoView({block:'start',behavior:'smooth'})
 async function loadBrain(){
  if(busy||document.hidden)return
  busy=true
  try{
   const r=await fetch(api+'/intelligence',{cache:'no-store',signal:AbortSignal.timeout(7000)})
   if(!r.ok)throw Error()
   data=await r.json()
   $('brainHealth').textContent=data.pending?'Starting':'Updated '+time(data.t)
   draw()
  }catch{$('brainHealth').textContent='Refresh delayed · last snapshot only'}
  finally{busy=false}
 }
 setTimeout(loadBrain,500);setInterval(loadBrain,10000)
})()
