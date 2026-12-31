;(()=>{
 const tabs=['Overview','Live decision','Memory bank','Mistake journal','Missed moves','Evolution','Timeline','Performance','TP lab']
 let index=0,data,busy=false
 const esc=x=>String(x??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const num=x=>Number.isFinite(x)?fmt(x):'—',pc=x=>Number.isFinite(x)?fmt(100*x,1)+'%':'—'
 const tbl=(head,rows)=>'<div class=brainTable><table><thead><tr>'+head.split('|').map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(rows.length?'':'<p>No observations yet.</p>')
 const cards=items=>'<div class=brainCards>'+items.map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div>'
 const title=x=>'<h4>'+esc(x)+'</h4>'
 const scores=xs=>tbl('Group|Closed|Win rate|Net USDT|Mean|PF|Max DD|Avg win|Avg loss',xs.map(x=>[x.name,x.n,pc(x.win),num(x.net),num(x.mean),num(x.pf),pc(x.dd),num(x.avgWin),num(x.avgLoss)]))
 function structure(s){
  const b=s.structure
  if(!b)return ''
  const m=b.market,l=b.location,x=s.open?b.original:b.preview
  if(!m)return '<p>Waiting for current ZEC market data. Research status uncertain.</p>'
  const words=a=>a?.join(' · ')||'—'
  const flow=f=>f.ready?(f.d>0?'Buyers':f.d<0?'Sellers':'Balanced')+' · '+f.label:'Collecting prints'
  const side=x?.d?direction(x.d):'No side'
  const rows=[
   ['Context',m.regime+' · '+(m.bias?direction(m.bias):m.bias===0?'Mixed':'Unknown')+' · '+m.volatility],
   [s.open?'Original thesis':'Candidate thesis',x?side+' · '+x.setup+' · '+x.expectation:s.open?'Pre-release entry · original terms retained':'No directional candidate'],
   ['Location',l?l.location+' · '+l.behavior+' · '+num(l.near.v)+' ('+num(l.near.z)+' ATR)':'Unknown'],
   ['Alignment',s.current?s.current.aligned+'/5 · primary requires all five':'Waiting for candles'],
   ['Trigger',s.current?num(s.current.pace)+'× · primary requires ≥1× and direction':'Awaiting volume'],
   ['Historical memory',(x?.memory?.n||0)+' comparable structural closes · mean '+num(x?.memory?.mean)+' USDT'],
   ['Risk & invalidation',x?'Hard boundary '+num(x.boundary)+' · research break '+num(x.invalid)+(x.fits?' within limit':' unavailable or out of budget'):'Waiting for entry inputs'],
   ['Execution',s.reason+' · estimated round trip '+num(x?.cost)+' USDT before funding'],
   ['Management',s.open?(b.status||'Original rules')+' · '+(b.management?.reason||'Monitoring'): 'Flat'],
   ['Exit',x?'Research objective · '+(x.target?.name||'Unknown')+' '+num(x.target?.v)+' · primary keeps fixed targets':'No structural objective'],
   ['Learning','Research only · '+(x?.evidence||'Unknown')+' evidence · '+(x?.memory?.weak||0)+' prior cases weakened']
  ]
  return title('ZEC perpetual · effort vs result')+cards([['15 seconds',flow(m.fast)],['60 seconds',flow(m.slow)],['Value area',num(m.area?.low)+' – '+num(m.area?.high)],['Point of control',num(m.area?.poc)]])+
   '<p>Observed '+Math.round(m.elapsed/1000)+' of 900 seconds · cumulative delta '+num(m.cvd)+' contracts. A partial profile cannot confirm value. Absorption and trapped flow are hypotheses.</p>'+
   tbl('Window|Buy|Sell|Delta|Volume ratio|Price move|Response|Efficiency',[m.fast,m.slow].map(f=>[f.seconds+'s',num(f.buy),num(f.sell),num(f.delta),num(f.acceleration),num(f.move),num(f.response),num(f.efficiency)]))+
   title('Decision path · '+(s.open?'managing position':'scanning'))+'<div class=path31>'+rows.map(([name,v],i)=>'<div><b>'+String(i+1).padStart(2,'0')+' / '+esc(name)+'</b><span>'+esc(v)+'</span></div>').join('')+'</div>'+
   cards([['Supports',words(x?.support)],['Conflicts',words(x?.conflict)],['Missing',words(x?.missing)]])+
   title('Observed structure · research only')+tbl('UTC anchor|VWAP|−2σ|+2σ',Object.entries(m.anchors).map(([k,v])=>[k,num(v?.v),num(v?.lower),num(v?.upper)]))+
   '<p>Closed hourly bars · volume-weighted hourly means for bands · UTC midnight, Monday and rolling 24h. Sessions start at 00, 08 and 16 UTC.</p>'+
   tbl('Nearest level|Price|ATR distance',(l?.levels||[]).slice(0,6).map(z=>[z.name,num(z.v),num(z.z)]))+
   tbl('EMA slope / ATR|Persistence|Spread|Bid depth|Ask depth|Imbalance|Added|Removed|OI change|Funding',[[num(m.slope),pc(m.persistence),num(b.spread),num(m.depth?.bid),num(m.depth?.ask),pc(m.depth?.imbalance),num(m.depth?.add),num(m.depth?.remove),num(m.oiChange),pc(m.funding)]])+
   '<p>OKX aggregate trades and five levels of depth. Size changes at matching prices over 15s can include cancellations. Individual orders and earlier depth are unknown.</p>'+
   tbl('Input|Last source timestamp',Object.entries(m.source).map(([k,t])=>[k,t?dt(t):'Unknown']))+
   title('Experimental triggers · no primary authority')+tbl('Strategy|State|Signal age|Expiry|Observation',b.tests.slice(2).map(r=>[r.name,r.active?r.status||'Open':'Scanning',num(b.checks[r.id]?.age/1000),b.checks[r.id]?.ttl?b.checks[r.id].ttl+'s':'—',r.active?r.active.expectation:r.reason]))
 }
 function results(s){
  const tests=s.structure?.tests
  if(!tests)return ''
  return title('Structure lab · forward only')+'<p>Clean closes since '+esc(dt(s.structure.started))+'. P and I0 are controls. Incomplete samples are excluded. No automatic promotion.</p>'+scores(tests)+
   tbl('Account|Excluded|Liquidations|Closes/day¹|MFE|MAE|Entry²|Exit³|Filtered bars|Unmatched wins',tests.map(r=>[r.name,r.excluded,r.liq,num(r.perDay),pc(r.mfe),pc(r.mae),pc(r.efficiency),pc(r.capture),r.blocked,r.missed]))+
   '<p>¹ At least one day in the denominator. ² Favorable share of observed range. ³ Net captured vs peak gross opportunity. Unmatched wins count profitable I0 entries without a same-time entry. They may overlap another position.</p>'+
   title('Regime · location · mode')+scores(tests.flatMap(r=>r.split.map(z=>({...z,name:r.id+' · '+z.name}))))
 }
 function draw(){
  const s=data
  if(!s||s.pending)return
  const a=s.current,m=a?.memory,base=s.accounts.find(r=>r.id==='P'),replay=Object.entries(s.replay?.buckets||{})
  let h=''
  if(index===0){
   h=cards([['Signal checks',s.decisions||0],['1× bars observed',s.signals||0],['Primary closes',base.n],['Research accounts',s.accounts.length-1],['Active filter',s.policy==='I0'?'Baseline':s.policy],['Promotions / rollbacks',s.promotions+' / '+s.rollbacks]])+
   '<p>Live paper trading · '+esc(s.version)+' · '+esc(s.mode)+'. Compare take-profit experiments under TP lab. Quality scores run in shadow mode. Only validated entry filters can affect new trades.</p>'+
   title('Historical replay · '+(s.replay?.done?'archive boundary reached':(s.replay?.pages||0)+' batches'))+
   '<p>Closed 15m candles, measured one hour forward in the direction of prior momentum. Overlapping price observations, excluding fees. Separate from paper results.</p>'+
   tbl('Pattern|Windows|Favorable|Mean move|Wide bars¹',replay.map(([k,x])=>[k,x.n,pc(x.positive/x.n),pc(x.sum/x.n),x.both]))+'<small>¹ A future bar touched both ±2% levels. Order unknown.</small>'+
   title('Research positions · estimated net USDT')+tbl('Account|Side|Entry|Margin|Stop|Target|P&L|Source',s.accounts.filter(x=>x.id!=='P'&&x.open).map(x=>[x.id+' · '+x.name,direction(x.open.side),num(x.open.e),num(x.open.margin),num(x.open.stop),num(x.open.target),num(x.open.net),x.open.setup]))
  }else if(index===1){
   h=structure(s)+title(s.open?'Current market · position already open':'Entry assessment')+'<p>'+esc(s.reason)+'</p>'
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
   h=title('Primary trade reviews · hypotheses, not proven causes')+tbl('Closed|Side|Entry|Net|Finding|Structure|Earlier failures|Confidence|Next test|MFE|MAE',s.reviews.map(x=>[dt(x.t),direction(x.side),num(x.entry),num(x.net),x.reason,x.structural,x.previousFailures,x.confidence,x.next,pc(x.mfe),pc(x.mae)]))+
   title('Alternative exits · excluded from balances')+'<p>'+s.watching+' post-exit studies active. Only trades opened after release get complete quote simulations.</p>'
   h+=title('After the exit · primary trades')+'<p>Price moves in the original direction, measured from the exit fill using complete one-minute candles starting at the next minute boundary. Target touches do not prove an executable fill.</p>'
   for(const r of s.reviews){
    const diary=s.diary?.[r.id]
    if(!diary?.results.length)continue
    if(diary.results.some(x=>x.target)&&r.why!=='Runner')h+='<p>Possible premature exit · '+esc(dt(r.t))+' · later target touch only.</p>'
    h+='<details><summary>'+esc(dt(r.t)+' · '+direction(r.side)+' · '+r.why)+' · '+diary.through+' min tracked</summary>'+tbl('Minutes|Close|Move|Best|Worst|Target touched',diary.results.map(x=>[x.m,num(x.close),pc(x.move),pc(x.best),pc(x.worst),x.target?'Yes':'No']))+'</details>'
   }
   if(s.latestScenario)h+=tbl('Plan|Simulation|Result|Est. USDT',s.latestScenario.results.map(r=>[r.name,r.model,r.why,num(r.net)]))
  }else if(index===4){
   const w=s.latestMiss
   h=title(s.missed+' moves recorded while flat')+'<p>Absolute movement of at least 1.5% within an hour while flat. Executability is unverified. No hypothetical profit credited.</p>'
   if(w)h+=tbl('Last move|From|To|Price move|Adverse|Initial blocker|Final blocker',[[dt(w.end),num(w.price),num(w.close),pc(w.change),pc(w.adverse),w.reason,w.block]])
  }else if(index===5){
   h=results(s)+title('Active entry filter · '+s.policy)+'<p>I0 is the unrestricted retry control. Each challenger needs 60 clean paired UTC days for training and 30 fresh days for validation, plus at least as many trades per arm. IC remains shadow-only.</p>'+
    tbl('Experiment|Phase|Days|Needed|Mean daily lift|DD|Cycle',s.challengers.map(x=>[x.id+' · '+x.name,x.phase,x.n??0,x.min??(x.phase==='train'?60:30),pc(x.lift),pc(x.arm?.dd),x.round]))
  }else if(index===6){
   h=title('Most recent recorded events')+s.timeline.map(e=>'<details><summary>'+esc(dt(e.t)+' · '+e.type+' · '+(e.value.reason||e.value.id||e.value.to||''))+'</summary><pre>'+esc(JSON.stringify(e.value,null,2))+'</pre></details>').join('')
  }else if(index===8){
   const lab=s.exitLab
   h=title('Take-profit lab · research only')
   if(!lab)h+='<p>Waiting for the first evaluation.</p>'
   else h+='<p>Started '+esc(dt(lab.started))+' · 2,000 paper USDT each. TP0 uses the original mode rules. Primary exits are unchanged. R is the planned loss at the initial stop.</p>'+
    tbl('Account|Exit plan|Position|Stop|Next target|Closed balance',lab.rows.map(r=>[r.k+' · '+r.name,r.rule,r.open?direction(r.open.side)+' · '+r.open.mode+(r.open.first?' runner':''):'Flat',num(r.open?.stop),r.open?.first&&r.open.target==null?'Trailing':num(r.open?.target),num(r.balance)]))+
    title('Matched entries vs TP0')+tbl('Plan|Matched|Mean lift in R|Clean closes|Net USDT|Mean USDT|Win rate|PF|Max DD|Partial|Runner exits|Excluded',lab.rows.map(r=>[r.name,r.matched,r.k==='TP0'?'Control':num(r.lift),r.n,num(r.net),num(r.mean),pc(r.win),num(r.pf),pc(r.dd),r.partial,r.runner,r.excluded]))+
    '<p>Matched trades share entry time, price, side, mode and filter. Results exclude gaps and unknown funding. Balances include all closes. Exits can change when the next entry is available.</p><p>TP1–4 and TP6 protect the remaining size at estimated break-even after costs. TP4 takes 25% with sustained initiative, 75% against it and 50% otherwise. Targets are returns on the margin of each portion. Quantities round to lots.</p>'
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
