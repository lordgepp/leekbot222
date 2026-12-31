;(()=>{
 const tabs=['Overview','Live decision','Memory bank','Mistake journal','Missed moves','Evolution','Timeline','Performance','TP lab','Quality','Profit retention','Entry timing','Regimes','Execution','Learning journal','Weekly','3R calculator','Move capture','Entry lab','Sizing']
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
   ['Alignment',s.current?s.current.aligned+'/5 · context · G requires 30m + 1h':'Waiting for candles'],
   ['Trigger',s.current?num(s.current.pace)+'× · G · ≥1× + 3m or 5m pullback + 15s flow and price recovery':'Awaiting volume'],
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
 const filters={}
 const ratio=(a,b)=>b?a/b:null
 function choose32(key,items){
  return '<label>'+key+' <select data-f="'+key+'"><option value="">All</option>'+[...new Set(items)].map(x=>'<option '+(filters[key]===String(x)?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>'
 }
 function matrix(v){
  const a=v.records
  const form=['Strategy','Mode','Side','Regime','Version'].map((k,i)=>choose32(k,a.map(r=>i===2?direction(r[i]):r[i]))).join('')+choose32('Aligned',['3m','5m','15m','30m','1H','4H','1Dutc','1Wutc'])+['From','Through'].map(k=>'<label>'+k+' UTC <input type=date data-f="'+k+'" value="'+(filters[k]||'')+'"></label>').join('')
  const groups=new Map()
  for(const r of a){
   if(['Strategy','Mode','Side','Regime','Version'].some((k,i)=>filters[k]&&filters[k]!==String(i===2?direction(r[i]):r[i])))continue
   if(filters.Aligned&&r[10][filters.Aligned]!==r[2]||filters.From&&r[5]<Date.parse(filters.From)||filters.Through&&r[5]>=Date.parse(filters.Through)+86400000)continue
   const key=r[0]+' · '+v.labels[r[0]]+' / '+r[3]+' / '+r[1]
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push(r)
  }
  const grid=[...groups].map(([key,list])=>{
   let n=list.length,w=0,l=0,up=0,down=0,peak=1,eq=1,dd=0
   for(const r of list){
    if(r[6]>0){w++;up+=r[6]}else if(r[6]<0){l++;down-=r[6]}
    eq*=1+r[6]/r[11];peak=Math.max(peak,eq);dd=Math.max(dd,1-eq/peak)
   }
   const mean=i=>list.reduce((a,r)=>a+r[i],0)/n
   return [key,n,pc(w/n),num(mean(6)),num(ratio(up,w)),num(ratio(-down,l)),num(ratio(up,down)),pc(dd),pc(mean(7)),pc(mean(8)),num(mean(9)/60000),n<30?'Sparse':'Descriptive']
  })
  return title('Regime performance')+'<p>Shadow selection · '+(v.recommendation?esc(v.recommendation.id)+' · '+v.recommendation.n+' separated observations · holdout mean '+num(v.recommendation.mean)+' USDT':'Waiting for 30 separated observations per strategy with positive results in both halves.')+'</p>'+'<div class=filters32>'+form+'</div><p>Clean forward closes · up to 150 per strategy and 1,500 overall. Timeframe filter requires alignment at entry. Green means positive average net.</p><div class=matrix32>'+tbl('Strategy / regime / mode|N|Wins|Mean|Avg win|Avg loss|PF|DD|MFE|MAE|Min|Evidence',grid)+'</div>'
 }
 function graph(a){
  const points=a.points.concat([[a.last,a.net]]),lo=Math.min(0,a.low),hi=Math.max(0,a.peak),y=x=>116-110*(x-lo)/(hi-lo||1)
  return '<svg role="img" aria-label="Estimated net USDT from entry to latest observation" viewBox="0 0 620 125" width="100%"><path stroke="#8a7ea3" stroke-dasharray="5 4" d="M5 '+y(0)+'H615"/><polyline stroke="'+(a.net>=0?'#62edce':'#ff668c')+'" stroke-width="2.5" fill="none" points="'+points.map(([t,n])=>[5+610*(t-points[0][0])/(a.last-points[0][0]||1),y(n)].join(',')).join(' ')+'"/></svg><small>'+esc(dt(points[0][0]))+' → '+esc(dt(a.last))+' · sampled net USDT · dashed zero</small>'
 }
 function draw32(s,i){
  const v=s.v32
  if(!v)return '<p>Waiting for forward observations.</p>'
  const g=v.grade,m=s.current?.memory,c=v.context,j=v.journey
  const note='<p>Research only · '+v.active+' paired studies running · '+v.completed+' finished · '+v.gaps+' gaps · '+v.overflow+' skipped at capacity. Studies settle together within 24h.</p>'
  const table=rows=>tbl('Method|N|Net|Mean|Win rate|Liquidations|Earlier than stop model|Partial entries|Fees|Funding|Slippage|Unknown',rows.map(([k,a])=>[k,a.n,num(a.net),num(ratio(a.net,a.n)),pc(ratio(a.wins,a.n)),a.liq,a.survivals||0,a.partialFills||0,num(a.fees),num(a.funding),num(a.slip),a.unknown]))
  if(i===9)return title('Live quality · experimental')+cards([['Grade',g?.grade],['Points',g?.score],['Coverage',g?g.coverage+'%':'—'],['Setup',s.current?.source],['Direction',c?.bias],['Volatility',c?.vol],['Structure',c?.structure],['Flow',c?.flow]])+
   '<p>'+esc(s.reason)+'. Missing factors earn zero. Grades are research scores, not win probabilities.</p>'+
   tbl('Factor|Points|Available|Evidence',(g?.factors||[]).map(([k,p,w])=>[k,p,w,p==null?'Missing':p/w>=.7?'Supports':p/w<.4?'Weak':'Mixed']))+
   title('Similar primary outcomes')+cards([['Independent clusters',m?.n],['Wins / losses',m?m.wins+' / '+m.losses:'—'],['Mean return',pc(m?.mean)],['Drawdown',pc(m?.drawdown)],['Closest distance',num(m?.distance)],['Common loss exit',m?.commonExit]])+
   title('Minimum grade · replay of actual forward entries')+tbl('Min|Trades|Win|Net|Mean|Per opportunity|PF|DD|Missed wins|Capture',v.tests.map(r=>[r.k,r.n,pc(r.win),num(r.net),num(r.mean),num(r.per),num(r.pf),pc(r.dd),r.missed,pc(r.capture)]))+title('Observed grade outcomes')+scores(v.calibration)
  if(i===10)return title('Profit retention · primary')+(j?'<p>'+esc(j.id)+' · '+(j.open?'Open':'Closed')+(j.gap?' · incomplete observations':'')+'</p>'+cards([['Peak net',num(j.peak)],['Peak return',pc(j.peakReturn)],['Net USDT',num(j.net)],['Surrendered',num(j.giveback)],['Captured',pc(j.capture)],['Worst retrace',num(j.worst)],['Runner',j.open?(j.first?'Active':'Pending'):'Closed'],['Stop',num(j.stop)],['ZEC left',num(j.left)],['Time to peak',num((j.peakAt-j.points[0][0])/1000)+'s']])+graph(j)+tbl('Milestone|First hit|Fell back below',Object.entries(j.hits).map(([k,x])=>[k+'%',dt(x.t),x.below?dt(x.below):'—'])):'<p>Waiting for the first primary entry tracked from inception.</p>')+title('Protective exits · matched primary opportunities')+note+tbl('Rule|Closed|Net|Average|Win rate|Unknown',Object.entries(v.trail).map(([k,a])=>[k,a.n,num(a.net),num(ratio(a.net,a.n)),pc(ratio(a.wins,a.n)),a.unknown]))
  if(i===11)return title('Entry timing · ZEC perpetual')+note+'<p>Expired signals contribute zero to returns per opportunity. Unknown samples stay separate. ET9 uses past trials when sufficient.</p>'+tbl('Method / expiry|Signals|Fills|Fill rate|Wait sec|Improved|Pre-entry MAE|Missed wins|Avoided losses|Mean / fill|Mean / signal|PF|DD USDT|Stops|MFE|MAE|First profit sec|Unknown',Object.entries(v.timing).map(([k,a])=>[k,a.opps,a.n,pc(ratio(a.n,a.opps)),num(a.delay/a.n/1000),pc(ratio(a.improve,a.n)),pc(ratio(a.pre,a.n)),a.miss,a.avoid,num(ratio(a.net,a.n)),num(ratio(a.net,a.opps)),num(ratio(a.positive,a.negative)),num(a.dd),a.stops,pc(ratio(a.mfe,a.n)),pc(ratio(a.mae,a.n)),num(a.green/a.profitable/1000),a.unknown]))
  if(i===12)return matrix(v)
  if(i===13)return title('Execution realism · estimates')+note+'<p>'+esc(v.spec.source)+' · observed '+esc(v.spec.asOf)+'. Linear USDT · cross collateral capped at twice initial margin or available capital. Mark checks and five levels of displayed liquidity. Unconfirmed fills excluded.</p>'+
   title('Execution stress')+table(Object.entries(v.timing).filter(([k])=>/ET0|depth|bp|Delay/.test(k)))+title('Leverage · common 3R exit study')+table(Object.entries(v.models))
  if(i===14)return title('What LeekBot has learned')+'<p>Only primary trades with adequate data. Examples within one hour are grouped. Associations are hypotheses. No automatic promotion from this panel.</p>'+
   (v.lessons.length?v.lessons.map(a=>'<details><summary>'+esc(a.tag)+' · '+a.n+' examples · '+esc(a.status)+'</summary><p>'+esc(dt(a.first))+' · '+a.losses+' losses · mean '+num(a.mean)+' USDT · '+esc(a.confidence)+'</p><p>Test · '+esc(a.idea)+' · hypothetical change if all tagged entries were skipped '+num(a.avoid)+' USDT · paired validation pending.</p><small>'+esc(a.ids.join(' · '))+'</small></details>').join(''):'<p>No qualifying clusters yet.</p>')+
   title('Loss filters · replay only')+scores(v.screens)+tbl('Filter|Change per opportunity',v.screens.map(x=>[x.name,num(x.lift)]))+
   title('Validation and rollback history')+tbl('Time|Decision|Reason',v.updates.map(x=>[dt(x.t),x.type,x.reason||x.id]))
  return title('Weekly reports · Monday UTC')+'<button id=weekly32>Export weekly JSON</button><p>Closed balances only. First week begins at deployment. Deposits are excluded from trading P&L. Mode comparisons use the same initial opportunities and settle with their study.</p>'+v.weeks.map((w,n)=>'<section class=week32>'+title((n?'Completed':'In progress')+' · '+dt(w.from))+
   cards([['Opening',num(w.opening)],['Deposits',num(w.deposits)],['Withdrawals',num(w.withdrawals)],['Closing',num(w.closing)],['Trading P&L',num(w.net)],['Trades',w.n],['Win rate',pc(w.win)],['Mean',num(w.mean)],['PF',num(w.pf)],['Drawdown',pc(w.dd)],['Capture',pc(w.capture)],['Missed moves',w.missed],['Average win',num(w.avgWin)],['Average loss',num(w.avgLoss)]])+
   tbl('Mode|Matched fills|Net USDT',Object.entries(w.modes).map(([k,x])=>[k,x.n,num(x.net)]))+'<p>Best / worst setup · '+esc(w.best?.name)+' / '+esc(w.worst?.name)+' · recurring loss · '+esc(w.repeatedLoss?.name)+'</p><p>Research mean leaders / laggards (30+ trades) · '+esc(w.bestResearch?.id)+' / '+esc(w.worstResearch?.id)+'</p><p>'+esc(w.testing)+' · '+w.validated.length+' validated promotions · '+esc(w.next)+'</p></section>').join('')
 }
 $('brainBody').addEventListener('change',e=>{if(e.target.dataset.f){filters[e.target.dataset.f]=e.target.value;draw()}})
 $('brainBody').addEventListener('click',e=>{
  if(e.target.id!=='weekly32')return
  const a=document.createElement('a')
  a.download='LeekBot-weekly.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(data.v32.weeks,null,2)],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 })
 let daily3=4,prob3=35
 function weekly3R(){
  const rates=[.02,.035*1.25,.05*1.5],labels=['Core','Fast','Max'],n=daily3*7,p=prob3/100
  const ending=(r,w)=>2000*(1+3*r)**w*(1-r)**(n-w)
  const money=z=>(z<0?'−':'')+'$'+fmt(Math.abs(z),2)
  const select=(id,label,xs,val)=>'<label>'+label+' <select id="'+id+'">'+xs.map(x=>'<option '+(x===val?'selected':'')+'>'+x+'</option>').join('')+'</select></label>'
  const mean=(r,count)=>2000*(1+r*(4*p-1))**count
  const outcomes=Array.from({length:n+1},(_,w)=>{
   let ways=1
   for(let i=1;i<=w;i++)ways*=(n+1-i)/i
   return {w,chance:ways*p**w*(1-p)**(n-w)}
  })
  return title('Full 3R · seven-day scenarios')+'<div class=filters32>'+select('daily3','Closes / day',[2,3,4,5,6],daily3)+select('prob3','Assumed win rate %',Array.from({length:101},(_,i)=>i),prob3)+'</div>'+
   '<p>2,000 USDT start · '+n+' trades. Each win earns three times the planned loss. Risk scales with balance. Assumes independent trades, exact net fills and no liquidation, gaps or lot rounding. No forecast or live performance.</p>'+
   tbl('Mode|Risk|Mean P&L|Mean balance|Wins to profit|Chance of profit|Median balance',rates.map((r,i)=>{
    const wins=outcomes.filter(x=>ending(r,x.w)>2000)
    let cum=0
    const mid=outcomes.find(x=>(cum+=x.chance)>=.5)
    return [labels[i],fmt(100*r,3)+'%',money(mean(r,n)-2000),money(mean(r,n)),wins[0].w+' / '+n,pc(wins.reduce((s,x)=>s+x.chance,0)),money(ending(r,mid.w))]
   }))+title('Mean weekly P&L at '+prob3+'%')+tbl('Daily|Weekly|Core|Fast|Max',[2,3,4,5,6].map(d=>[d,d*7,...rates.map(r=>money(mean(r,7*d)-2000))]))+
   title('Every possible finish · ending balances')+tbl('Wins|Losses|Hit rate|Probability|Core|Fast|Max',outcomes.map(x=>[x.w,n-x.w,pc(x.w/n),pc(x.chance),...rates.map(r=>money(ending(r,x.w)))]))
 }
 $('brainBody').addEventListener('change',e=>{
  if(!['daily3','prob3'].includes(e.target.id))return
  if(e.target.id==='daily3')daily3=+e.target.value
  else prob3=+e.target.value
  e.target.blur();draw()
 })
 function captureView(v){
  if(!v)return '<p>Waiting for the first research evaluation.</p>'
  const z=v.live,b=v.bins,avg=k=>b[k]?.n?num(b[k].sum/b[k].n):'—'
  return title('Move capture · shadow research')+
   '<p>Strategy G retains the full 3R exit. Each matched study copies one primary entry. Results stay separate from account P&L. R is that trade’s planned loss.</p>'+
   cards([['Matched sets',b.Primary?.n||0],['In progress',v.pending],['Mean giveback · R',avg('Giveback')],['Best move after exit · mean R',avg('After exit')],['Excluded / capacity skips',v.excluded+' / '+v.skips],['Research errors',v.errors]])+
   '<p>Best move measures the most favorable quote within one hour after closing. It is hindsight, not a realizable return. Sets complete after all paths resolve and the follow-up ends.</p>'+
   (v.active||[]).map(j=>title('ZEC '+direction(j.d)+' · '+esc(j.mode)+' · '+esc(dt(j.t)))+
    '<p>'+esc(j.hold?.classification||'Flow pending')+' · Entry '+num(j.entry)+' · USDT estimates</p>'+
    tbl('Shadow exit|State|Remaining|Peak|Exit threshold¹|Closed net',j.paths.map((r,i)=>[v.labels[i],r.why||(r.hit?'Protecting':'Tracking'),pc(r.remaining),num(r.peak),r.why?'—':num(r.floor),num(r.net)]))).join('')+
   '<p>¹ Thresholds trigger on observed quotes. Gaps and execution costs can reduce the final fill.</p>'+
   title('Same entry · 15 exits')+tbl('Exit|Sets|Mean R|Lift vs 3R|Drawdown R¹|Later entries blocked',v.labels.map((k,i)=>[k,b[k]?.n||0,avg(k),avg('lift'+i),num(b[k]?.dd),b['blocked'+i]?.sum??'—']))+
   '<p>¹ In study completion order. Overlapping trades make this different from portfolio drawdown. A and B close 75% or 50% at 3R. C–F test structure, volatility, fading momentum and opposing flow. R1–3 trail by 100, 150 or 200 percentage points of initial margin after 3R. R4 uses volatility, R5 uses closed 15m candles, R6 tests stepwise protection from +100%. R7 banks half at 3R. R7 and R8 combine structure, volatility and profit floors. R6–8 require 15 seconds of reversal evidence for a signal exit. Hard stops always apply. All paths have a 24h research cutoff.</p>'+
   title('Missed moves · sampled once per 15 min per side and category')+
   tbl('Setup and position|Episodes|Resolved shadows|Mean R',Object.entries(v.episodes).map(([k,n])=>[k,n,b[k]?.n||0,avg(k)]))+
   '<p>Same-side exposure counts as participation. Shadow trades can overlap. Failed flow means price disagreed with net pressure.</p>'+
   title('50× · same entry time, different margin models')+
   tbl('Mode|Pairs|Stop only · R|Isolated · R|Liquidations',['Core','Fast','Max'].map(k=>[k,b[k+' stop']?.n||0,avg(k+' stop'),avg(k+' isolated'),b[k+' liquidations']?.sum??'—']))+
   '<p>Mark-based isolated estimate with stored maintenance tiers. Real fills, liquidation charges and tier changes may differ.</p>'+
   title('Current setup · research only')+(z?cards([['Environment',z.env],['Opportunity',z.type||'Unclassified'],['15s / 60s',z.pair.join(' / ')],['ATR',num(z.atr)],['Invalidation',num(z.invalid)],['Risk-capped ZEC',num(z.qty)],['Room · R',num(z.room)],['Daily VWAP distance · ATR',num(z.extended)] ]):'<p>Waiting for a current directional sample at 1× pace.</p>')+
   title('Completed studies · prior evidence at entry')+tbl('Start|Setup|Environment|First min adverse|Exit|Net R|Prior cases|Forward mean R',v.recent.map(r=>[dt(r.t),r.tag,r.env,pc(r.early),r.why,num(r.R),r.memory.n,num(r.memory.forward)]))+
   '<p>First 30 comparable completed cases form the reference. Later cases are tracked separately. No automatic promotion.</p>'
 }
 function sizingView(v){
  if(!v)return title('Position sizing · waiting for shared server')
  const equity=r=>r.cash+(r.p?.live||0),fresh=Date.now()-v.checked<18000
  const ok=r=>r.dd<.25&&!r.excluded&&!r.skips&&!r.p?.gap
  const label=r=>fmt(r.bp/100,2)+'% '+(r.adaptive?'adaptive':'fixed')
  const list=mode=>v.rows.filter(r=>r.mode===mode).sort((a,b)=>Number(ok(b))-Number(ok(a))||equity(b)-equity(a))
  const leaders=['Core','Fast','Max'].map(m=>{
   const a=list(m).find(r=>ok(r)&&r.n&&equity(r)>2000)
   return [m,fresh&&a?label(a):'No qualifying gain']
  })
  return title('Position sizing · forward paper study')+
    cards([['Since',dt(v.started)],['Simulations',v.rows.length],['Last tick',v.checked?dt(v.checked):'Starting'],['Errors',v.errors]])+
    '<p>'+esc(fresh?v.wait:'Delayed · last snapshot')+' · $2,000 starts · 50× isolated · ZEC perpetual only. Both filters, full 3R and no timer.</p>'+
    title('Highest observed equity under 25% drawdown')+cards(leaders)+
    '<p>Early results include open P&L. Rankings require a close, no missed sizing or data gaps, and peak equity decline below 25%. This screen does not halt trading or change the primary bot.</p>'+
    ['Core','Fast','Max'].map(m=>title(m)+tbl('Base margin|Equity $|Net $|Peak decline|Closed|Win rate|Liquidations|Worst run|Half size|Position|Status',list(m).map(r=>[label(r),num(equity(r)),num(equity(r)-2000),pc(r.dd),r.n,r.n?pc(r.wins/r.n):'—',r.liq,r.worst,r.half,r.p?(r.p.d>0?'Long':'Short')+' $'+num(r.p.margin):'Flat',r.p?.gap||r.excluded?'Data gap':r.skips?'Size skipped':r.dd>=.25?'Over limit':!r.n?'Collecting':'Under limit']))).join('')+
    '<p>Base margin is a percentage of current closed balance. Adaptive halves the next allocation after two losses or a 10% closed drawdown. Isolated liquidation uses the current mark, tier snapshot, entry fee and sampled funding. A forced close costs the full isolated margin in this stress test. Drawdown tracks estimated exit equity on observed quotes.</p>'
 }
 function filtersView(v){
  if(!v)return title('Entry lab · waiting for shared server')
  const rows=Object.values(v.rows),fresh=Date.now()-v.checked<18000
  return title('Entry lab · forward paper accounts')+
   cards([['Since',dt(v.started)],['Last tick',v.checked?dt(v.checked):'Starting'],['28-day window',v.fold+1],['Engine errors',v.errors]])+
   '<p>Independent $2,000 starts · 50× ZEC perpetual · closed balance excludes open P&L. G mirrors primary entry logic from the lab start. Research never changes the primary.</p>'+
   ['Core','Fast','Max'].map(mode=>title(mode+' · walk selection '+(v.selected[mode]||'G'))+
    tbl('Variant|Balance $|Net $|Closed|Wins|Peak decline|Worst run|Open P&L|Position / waiting for|Excluded|Liquidations',rows.filter(r=>r.mode===mode).map(r=>[r.k,num(r.balance),num(r.balance-2000),r.n,r.n?pc(r.w/r.n):'—',pc(r.dd),r.worst,r.p&&fresh?num(r.p.live):'—',r.p?(r.p.d>0?'Long':'Short')+(r.p.gap?' · gap':r.p.hit?' · runner':''):r.reason,r.excluded,r.liq]))).join('')+
   title('Rules frozen at entry')+'<p>ATR requires 15m average true range below 1% of price. Pace skips 1.5× to below 3×. Both applies both filters. G and Both take full 3R without a timer. Both timed adds a 24h cap. B closes half at 3R, protects the rest near break-even and exits by 24h.</p>'+
   '<p>Half risk, Regime and Isolated each extend Both B independently. Half risk halves sizing after two losses or a 10% drawdown. Regime requires a matching 15m bullish or bearish trend. Isolated models tiered mark liquidation. G isolated tests primary rules. Gap or missing settlement exits are excluded.</p>'+
   '<p>Walk uses only the previous 28-day window. At least 30 complete trades, positive total R and at most 10R drawdown qualify. Highest (total R minus drawdown R) per trade wins. Defaults to G. No primary promotion.</p>'+
   title('Latest research exits')+tbl('Local time|Mode|Variant|Exit|Net $',v.recent.map(x=>[dt(x.t),x.mode,x.k,x.why,x.excluded?'Excluded':num(x.net)]))+
   title('Walk-forward decisions')+tbl('Local time|Mode|Window|Selection',v.reviews.map(x=>[dt(x.t),x.mode,x.fold+1,x.pick]))
 }
 function draw(){
  const s=data
  if(!s||s.pending)return
  const a=s.current,m=a?.memory,base=s.accounts.find(r=>r.id==='P'),replay=Object.entries(s.replay?.buckets||{})
  let h=''
  if(index===19)h=sizingView(s.sizing)
  else if(index===18)h='<button id="openSizing">Position sizing ↗</button>'+filtersView(s.filters)
  else if(index===17)h='<button id="openLab36">Entry lab · 36 forward accounts ↗</button>'+captureView(s.capture)
  else if(index===16)h=weekly3R()
  else if(index>=9)h=draw32(s,index)
  else if(index===0){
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
   else h+='<p>Started '+esc(dt(lab.started))+' · 2,000 paper USDT each. TP0 uses the original mode rules. New primary entries use a full 3R exit. R is the planned loss at the initial stop.</p>'+
    tbl('Account|Exit plan|Position|Stop|Next target|Closed balance',lab.rows.map(r=>[r.k+' · '+r.name,r.rule,r.open?direction(r.open.side)+' · '+r.open.mode+(r.open.first?' runner':''):'Flat',num(r.open?.stop),r.open?.first&&r.open.target==null?'Trailing':num(r.open?.target),num(r.balance)]))+
    title('Matched entries vs TP0')+tbl('Plan|Matched|Mean lift in R|Clean closes|Net USDT|Mean USDT|Win rate|PF|Max DD|Partial|Runner exits|Excluded',lab.rows.map(r=>[r.name,r.matched,r.k==='TP0'?'Control':num(r.lift),r.n,num(r.net),num(r.mean),pc(r.win),num(r.pf),pc(r.dd),r.partial,r.runner,r.excluded]))+
    '<p>Matched trades share entry time, price, side, mode and filter. Results exclude gaps and unknown funding. Balances include all closes. Exits can change when the next entry is available.</p><p>TP1–4 and TP6 protect the remaining size at estimated break-even after costs. TP4 takes 25% with sustained initiative, 75% against it and 50% otherwise. Targets are returns on the margin of each portion. Quantities round to lots.</p>'
  }else{
   h=title('First vs latest · non-overlapping groups')+s.windows.map(w=>w.ready?scores([{...w.first,name:'First '+w.n},{...w.last,name:'Latest '+w.n}]):'<p>'+w.n+' vs '+w.n+' · need '+(2*w.n-base.n)+' more closes</p>').join('')+
   title('Primary strategy versions')+scores(s.versions)+title('Primary quality score · forward evidence')+scores(s.calibration)
  }
  const el=$('brainBody'),scroll=[...el.querySelectorAll('.brainTable')].map(x=>x.scrollLeft)
  if(el.querySelector('details[open]'))return
  if(el.contains(document.activeElement)&&document.activeElement.matches('select,input'))return
  el.innerHTML=h
  for(const cell of el.querySelectorAll('.matrix32 tbody td:nth-child(4)')){
   const value=Number(cell.textContent.replaceAll(',',''))
   if(value)cell.style.color=value>0?'#5df2c8':'#ff658f'
  }
  el.querySelectorAll('.brainTable').forEach((x,i)=>x.scrollLeft=scroll[i]||0)
 }
 const nav=$('brainNav')
 tabs.forEach((name,i)=>{const b=document.createElement('button');b.textContent=name;b.setAttribute('aria-pressed',i===0)
 b.onclick=()=>{index=i;[...nav.children].forEach((n,j)=>n.setAttribute('aria-pressed',i===j));$('brainBody').innerHTML='';draw()};nav.append(b)})
 document.addEventListener('click',e=>{if(e.target.closest('a[href="#capture"]')){nav.children[17].click();$('brain').scrollIntoView()}})
 $('brainBody').addEventListener('click',e=>{if(e.target.id==='openLab36'){nav.children[18].click();location.hash='filters'}})
 $('brainBody').addEventListener('click',e=>{if(e.target.id==='openSizing'){nav.children[19].click();location.hash='sizing'}})
 if(location.hash==='#sizing'){nav.children[19].click();$('brain').scrollIntoView()}
 if(location.hash==='#filters'){nav.children[18].click();$('brain').scrollIntoView()}
 if(location.hash==='#capture'){nav.children[17].click();document.getElementById('brain').scrollIntoView()}
 if(location.hash==='#calculator3R'){nav.children[16].click();document.getElementById('brain').scrollIntoView()}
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
