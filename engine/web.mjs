import fs from 'node:fs'
import '../share.mjs'
const read=x=>fs.readFileSync(x,'utf8')
const {API_ORIGIN,SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY}=process.env
if(![API_ORIGIN,SUPABASE_URL].every(s=>/^https:\/\/[.a-z0-9-]+$/.test(s))||!SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_'))throw Error('Supply public origins and publishable key')
let html=read('public/index.html')
fs.writeFileSync('public/demo.html',html)
function splice(a,b,insert=''){
 const i=html.indexOf(a),j=html.indexOf(b,i+a.length)
 if(i<0||j<0)throw Error('Missing anchor '+a)
 html=html.slice(0,i)+insert+html.slice(j)
}
splice("function showPositions(", "function netNow(")
splice('const paperRequest=','const $=id', 'const api='+JSON.stringify(API_ORIGIN)+',authBase='+JSON.stringify(SUPABASE_URL)+',publicKey='+JSON.stringify(SUPABASE_PUBLISHABLE_KEY)+'\n')
splice('function quote(){','let depth=null','function quote(){return state?.quote}\n')
splice(" $('notice').textContent=formatted".replace('formatted','failed?'),"\n}",` $('notice').textContent=failed?'Shared account unreachable · retrying':!state?'Connecting to the server…':state.error|| (p?'Tracking '+direction(p.d)+' · '+p.setup+(p.gap?' · data gap':''):state.paused?'Paused':state.reason||'Scanning')
 serverPulse()`)
splice('async function packet()','async function call(')
splice("$('save').onclick=", "for(const k of ['events','trades'])", "$('save').onclick=downloadHistory\n")
splice('function snapshot(){','function option(',`function snapshot(){
 const a=state?.observation
 return a&&a.end===bucket(Date.now())+B?{a:{...a,setup:a.source}}:null
}
connected=true
socket('business',labels.map(k=>'candle'+k))
`)
splice('<div id=botConfig>', '<form id=capitalForm>',`<div id=botConfig>
<div class="row configTitle"><div><svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" fill="none" stroke-width="1.6"><path d="M1 5h4m5 0h9M1 15h9m5 0h4"/><circle cx="7.5" cy="5" r="2.5"/><circle cx="12.5" cy="15" r="2.5"/></svg>Bot settings</div><button id=pause disabled>Pause bot</button><button id=unlock>Owner sign in ↗</button></div>
<div id=openTerms hidden></div><div class="row modeLegend"><span>Next trade · 50×</span><b id=limitNote></b></div>
<div id=modeOptions></div><form id=limitForm><button type=submit>Apply to next trades</button><small id=modeStatus role=status></small></form>
<div id=modeSummary></div>
<div class="row modeLinks"><button id=brainLink>◈ Intelligence</button><button id=compare>Strategy lab ↗</button><span id=learn hidden></span><span id=modeLock>View only</span></div>
<details id=funds><summary>Account capital</summary>`)
splice('<button id=pause disabled>Pause bot</button></div><details id=labInfo>', '<div id=setupPane>', '</div>\n')
html=html.replace('Starting USDT · bot only','Total capital contributed · USDT').replace('Why no entry?','Decision details').replace('◎ LEEKBOT SETUP','LEEKBOT SETUP')
splice('This demo stores balances','<details><summary>How fills','The shared engine runs independently while hosting is available. Local demo accounts remain separate. ')
splice(' const matches=f.filter',' const stats=closed',` const slot=now+1
 const trends=[3,5,15,30,60].map(minutes=>{
  const z=s?.trends?.find(x=>x.minutes===minutes)
  const ms=minutes*60000
  return z&&z.end===Math.floor(now/ms)*ms?z:{minutes,d:null}
 })
 const bounce=!s?.error&&now-s?.observation?.recovery?.at<10000?s.observation.recovery:null
 const dips=trends.slice(0,2).filter(z=>z.d*d<0||z.body*d<0)
 $('setupTrend').innerHTML=head('03 / G · Trend pullback · live')+trends.slice(3).reverse().map(z=>item((z.minutes===60?'1h':'30m')+' · closed',z.d==null?'Pending':z.d===1?'↑ Up':z.d===-1?'↓ Down':'Mixed',z.d==null?null:z.d===d,'EMA 8 / 20 with 0.15% VWAP tolerance')).join('')+
 item('3m or 5m pullback',dips.map(z=>z.minutes+'m').join(' + ')||'None',!!dips.length,'Either closed candle or trend against the higher timeframe direction qualifies.')+
 item('15s price change',bounce?fmt(bounce.move,3):'Pending',bounce?bounce.move*d>0:null,'Price and net taker volume must both turn in the entry direction.')+
 '<div class=ruleNote>15m trend · '+(trends[2].d==null?'Pending':trends[2].d>0?'Up':trends[2].d<0?'Down':'Mixed')+' · context only</div>'
`)
html=html.replace("framesList={'5m'", "framesList={'3m':'3m','5m'")
 .replace('First target aims for at least 3R and 100% margin return before funding. A quarter can run toward at least 300% on that portion.', 'New primary entries close the whole position at three times planned risk.')
 .replace("line('Liq. estimate',fmt(p.liq))","line('Liquidation',p.model==='stop-only'?'Excluded in simulation':fmt(p.liq))")
 .replace('3R minimum target','First target')
 .replace('1.0× pace · 0.4% stop','1.0× pace · G pullback')
 .replace('Trend and patterns are informational. One entry per 15m bar. The stop is 0.4% from the simulated fill.', 'G requires matching closed 1h and 30m trends, an opposing closed candle or trend on 3m or 5m, and 15s taker delta and price change back in the higher trend direction. The EMA direction tolerates up to 0.15% against VWAP. Three-bar momentum and patterns are context only. Re-entry requires a new quote while flat. Primary trades close 100% at 3R net. Core targets +300%, Fast +375% and Max +450% of margin. Base stops on margin are Core −100%, Fast −125%, Max −150%. Stop research and AG vary this threshold. This hypothetical test excludes liquidation except for research accounts T and U.')
 .replace('trend and patterns are context only','30m + 1h with pullback')
 .replace('Auto · both sides · 1.0× trigger','Auto · G pullback + 1.0× pace')
 .replaceAll('s?.lastDecision>=end+B','false').replaceAll('s.lastDecision<end+B','true')
 .replace("if(false)reasons.push('Entry used for this 15m candle.')",'')
 .replace("false?'Next candle pending':",'').replace("false?'Already used':'Once per bar',s?true:null","'New quote',null")
 .replace("'Stop '+fmt(stop)", "proposed?'Stop '+fmt(proposed.stop):'Blocked'")
 .replace(" const decision=s?.lastDecision",` const preview=s?.position||proposed
 $('setupRisk').innerHTML+=item('Initial stop','−'+fmt(100*(preview?.netStop??s?.limits?.stopMultiple??1),0)+'%',null,'Paper stop on margin. Liquidation excluded. Fast and Max can lose more than the margin.')
 if(preview?.full3R)$('setupRisk').innerHTML+='<div class=ruleNote>Full exit · 3R · +'+fmt(300*preview.netStop,0)+'% on margin · no partials</div>'
 else if(preview?.partialReturn)$('setupRisk').innerHTML+='<div class=ruleNote>'+(preview.first?'25% running · +300% target · stop at entry':'Core · −100% stop · close 75% at +75% · 25% to +300%. Stop-only simulation.')+'</div>'
 const decision=s?.lastDecision`)
html=html.replace('LOCAL PAPER DEMO','SHARED PAPER · 50×')
 .replace('</style>',()=>read('engine/desk.css')+'</style>')
 .replace('<div class=terminal>',()=>read('engine/panels.html')+'<div class=terminal>')
 .replace('<div id=notice>',()=>read('engine/brain.html')+read('engine/research.html')+'<div id=notice>')
 .replace('function line(a,b',()=>read('engine/desk.js')+'\nfunction line(a,b')
 .replaceAll('paperRequest(', 'serverRequest(')
 .replace("body:action==='tick'?JSON.stringify(await packet()):null","body:null")
 .replace('if(submitting)return;state=s;failed=false;render()',`if(submitting||s.checked<state?.checked)return;state=s;failed=false;if(s.market?.depth)useDepth(s.market.depth);render()`)
 .replace('return p.gross+','return (p.funding||0)+p.gross+')
 .replace("p.size-p.fee-price","p.size+(p.funding||0)-p.fee-price")
 .replace('q===stream?', 'state?.runtime?')
 .replace('const risk=s?lost<30&&streak<3&&s.balance>0:null','const losses=reset?0:s?.lossCount||0; const risk=s?s.balance>0&&s.balance>=(s.limits.fixedMargin||0):null')
 .replace('plan({d:auto,stop},q,budget)', 'plan({d:auto,stop},q,Infinity,{...s.limits,balance:s.balance})')
 .replace('const budget=s?Math.min(5,30-lost,s.balance*.01):0','')
 .replace("item('Daily losses',s?fmt(lost)+' / 30 USDT':'No state',s?lost<30:null)","item('Losing trades today',s?losses+' · uncapped':'No state',null)")
 .replace("item('Loss streak',s?streak+' / 3':'No state',s?streak<3:null", "item('Loss total',s?fmt(lost)+' USDT':'No state',null")
 .replace("line('Daily losses',fmt(s.lost)+' / 30')","line('Losing trades today',(s.lossCount||0)+' · uncapped')")
 .replace("cell('Size · ZEC',fmt(v.left))", "cell('Size · USD est.',(n==null?'Stale':usdSize(v.left,q.last))+'<em>'+usdSize(v.margin,1)+' margin</em>')")
 .replace("fmt(p.left)+' ZEC · '+p.setup", "(net==null?'Size stale':usdSize(p.left,q.last))+' · '+p.setup")
 .replace("fmt(p.left)+' ZEC'", "usdSize(p.left,p.e)+' at entry'")
 .replace("fmt(p.size)+' ZEC'", "(fresh?usdSize(p.size,q.last):'Size stale')")
 .replace("line('Size',fmt(size)+' ZEC')+line('Notional',fmt(size*e)+' USDT')", "line('Size · USD est.',usdSize(size,e))")
 .replaceAll("line('Size',fmt(x.size)+' ZEC')", "line('Size at entry · USD est.',usdSize(x.size,x.e))+line('Initial margin',usdSize(x.margin,1))")
 .replace("line('Original stop',fmt(x.initialStop))","line('Exit model',x.liq?'Liquidation enabled':x.model==='stop-only'?'Paper stop only':'Legacy')+(x.liq?line('Liquidation estimate',fmt(x.liq)):'')+line('Original stop',fmt(x.initialStop))")
 .replace("line('Original stop',fmt(x.initialStop))","line('Entry mode / planned loss',x.mode?x.mode+' · '+fmt(x.plannedLoss)+' USDT':'Legacy sizing')+line('Original stop',fmt(x.initialStop))")
 .replace('Planned risk is capped at 5 USDT or 1% of balance, whichever is less. Daily halt at 30 USDT of gross losses or three consecutive losses, resetting at UTC midnight.', 'Core, Fast and Max allocate 2%, 3.5% and 5% of balance. Margin is not a loss target. Core rounds down to 0.04 ZEC increments for exact quarter exits. Other modes use 0.01 ZEC. Daily losses are recorded without a cap.')
 .replace("item('Bot enabled',s?", "item(s?.position?'Entry mode':'Next mode',s?.position?entryTerms(s.position).name:s?.limits?.name||'—',null)+item('Bot enabled',s?")
 .replace("s.paused?'Paused':failed", "s.paused?'Paused':failed")
 .replace("state.paused?'Paused':failed", "state.paused?'Paused':failed")
 .replace("Daily loss limit, loss streak or balance blocks entry.","Insufficient paper balance.")
 .replace('Estimated liquidation uses 1% maintenance margin.', 'Manual trades retain their separate original liquidation model.')
 .replace('Limits reset at midnight UTC. Balance must stay positive.', 'Counters reset at midnight UTC. Margin and fees must be covered.')
 .replace('No funding, depth or exchange matching engine is modeled.','Funding uses settled rates with sampled mark prices. Liquidation is approximate and order queue depth is not modeled.')
 .replace('Keep the page active','Server monitors exits').replace('Both directions trade automatically while this page is active.', 'Both sides run on the server.')
 .replace("line('Gap',x.gap?", "line('Trade ID',x.id)+line('Version',x.version)+line('Gross / funding',fmt(x.gross)+' / '+fmt(x.funding,4))+line('MFE / MAE',fmt(100*x.mfe)+'% / '+fmt(100*x.mae)+'%')+line('Duration',fmt(x.duration/60000,1)+' min')+line('Gap',x.gap?")
 .replace("const a=state?.observation","const a=state?.observation")
 .replace("const delta=closed&&a?.delta!=null?a.delta:tape?stats.buy-stats.sell:null","const delta=closed?a?.delta:state?.observation?.delta")
 .replace('const stats=closed?', 'const stats=closed?')
 .replace('const tape=stats&&','const tape=closed&&stats&&')
 .replace("const b=book[end],hist=", "const b=!s?.error&&now-s?.observation?.recovery?.at<10000?{...s.observation.recovery,full:true}:null,hist=")
 .replace("item('Taker delta'+tag","item((closed?'Taker delta':'15s taker delta')+tag")
 .replace("If tied or older than 10 seconds, use candle direction.","G requires matching price movement over the same 15 seconds.")
 .replace("No clear side. Both trade pressure and candle direction are neutral.","Waiting for directional 15s trade pressure.")
 .replace('const tape=closed&&stats&&','const tape=(closed||state?.observation?.delta!=null)&&stats&&')
 .replace('const a=state?.observation','const a=state?.error?null:state?.observation')
 .replace("setInterval(recoverFeeds,2500)","setInterval(refreshHistory,15000)")
 .replace("\nrecoverFeeds()\n","\nrefreshHistory()\n")
 .replace("const s=state,a=s.signal", "const s=state,a=s.signal")
 .replace("if(!r.ok)throw Error();let s=await r.json();if(submitting", "if(!r.ok)throw Error();let s=await r.json();if(submitting")
 .replace("if(!market.length&&selected==='15m'", "try{const rr=await fetch(api+'/candles?bar='+selected);const rows=await rr.json();if(g===sequence&&rows.length){market=rows.slice(-100).map(candle);draw('chart');$('chartError').textContent='Exchange chart unavailable · server archive';return}}catch{}if(!market.length&&selected==='15m'")
 .replace("if(s?.position)reasons.push", "if(s?.reason&&!s?.position)reasons.push(s.reason);if(s?.position)reasons.push")

html=html.replace("window.currentProbe=snapshot","").replace("function snapshot(){", `window.lastBar=()=>{
 const end=bucket(Date.now())
 if(historyData?.end!==end)return null
 try{
  const sets=historyData.sets.map((rows,i)=>{const ms=[96,4,2,1][i]*900000;return candles(rows,ms,Math.floor(end/ms)*ms,60)})
  const mins=candles(historyData.mins,60000,end,15)
  const v=analyze(sets,mins,[],end)
  v.gates={'Volume ≥ 1×':v.f[3].rv>=1,'Daily + 1h':!!v.d&&v.f[0].d===v.f[1].d,'Three aligned':v.aligned>=3,'Pattern':!!v.setup}
  return v
 }catch{return null}
}
function snapshot(){`).replace("state=s;failed=false;if(s.market", "state=s;s.signal=window.lastBar?.();failed=false;if(s.market").replace("Entry checklist</h2>","Closed context</h2>")
// Shared account presentation
html=html
 .replace('id=trades class=active>Closed','id=trades class=active>Closed trades')
 .replace('Closed P&amp;L</small><b id=net','Closed trades · net</small><b id=net')
 .replace('Open P&amp;L est.</small><b id=pnl','Active trade · net est.</small><b id=pnl')
 .replace("money('pnl',netNow(p,q,t))","if(state)cashView(state,failed||state.error||!Number.isFinite(q?.last)?null:netNow(p,q,t))")
 .replace(" $('balance').textContent=fmt(s.balance);money('net',s.balance-(s.startingBalance??2000))","")
 .replace("item('Balance > 0',s?fmt(s.balance)", "item('Balance > 0',s?fmt(cashBalance(s))")
 .replace("line('Original stop',fmt(x.initialStop))","(x.fills||[]).map(f=>line(f.why+' · '+dt(f.t),usdSize(f.qty,f.fill)+' at '+fmt(f.fill))).join('')+line('Original stop',fmt(x.initialStop))")


 .replace("const h=state?.runtime,now=Date.now()", "const h=state?.runtime,now=quoteClock()")
 .replace("let t=Date.now(),q=quote(),fresh=q&&Math.abs(t-q.ts)<20000","let t=quoteClock(),q=quote(),fresh=q&&Math.abs(t-q.ts)<18000")
 .replace("const now=Date.now(),end=bucket(now),s=state","const now=quoteClock(),end=bucket(now),s=state")
 .replace("netNow(p,q,Date.now())","netNow(p,q,quoteClock())")
 .replace("Math.abs(Date.now()-quote().ts)<20000","Math.abs(quoteClock()-quote().ts)<18000")
 .replace("try{let r=await serverRequest('/paper?action='","try{const sent=performance.now();let r=await serverRequest('/paper?action='")
 .replace("state=s;s.signal=window.lastBar", "sampleClock(s,sent);mark=s.quote;state=s;s.signal=window.lastBar")
 .replace("AbortSignal.timeout(7500)","AbortSignal.timeout(15000)")
 .replace("Date.now()-q.ts<15000&&mark&&Date.now()-mark.mt<15000","Math.abs(quoteClock()-q.ts)<15000&&Math.abs(quoteClock()-q.mt)<15000")
 .replace("if(!p||!q||Math.abs(t-q.ts)>=18000","if(!p||!q||Math.abs(t-q.mt)>=18000||Math.abs(t-q.ts)>=18000")
splice(" const wins=s.trades.filter", " $('pause').disabled", " $('summaryLine').innerHTML=historyScore(s)\n")
splice("'<details><summary>'+dt(x.exit)", "+line('Opened',dt(x.opened))", "'<details><summary>'+historyCard(x)+'</summary>'")
splice('<section id=positionsPanel>', '<section id=book>', `<section id=positionsPanel aria-label="Open positions">
<div id=posRows></div><div id=partialFill hidden></div>
<details id=accountMath><summary><span>Bot account</span><span id=cashView></span></summary>
<div id=mathRows></div><small id=cashNote></small></details></section>
`)
const card=html.split("x.detail+'</span></div>':")[1]?.split(").join('')||'<p class=muted>No '")[0]
if(!card?.startsWith("'<details><summary>'+historyCard")||!card.endsWith("+'</details>'"))throw Error('Journal markup changed')
splice(" if(!$('journal').querySelector('details[open]')"," $('journal').dataset.count=String(s.trades.length)", " renderLedger(s,x=>"+card+")\n")
html=html.replace(" $('summaryLine').innerHTML=historyScore(s)","")
 .replace('id=trades class=active>Closed trades</button>', 'id=trades class=active>Current version</button><button id=versions>Past versions</button>')
 .replace('<div id=summaryLine>', '<div id=versionNote></div><div id=summaryLine>')
 .replaceAll("['events','trades']","['events','trades','versions']")
html=html.replace('plan({d:auto,stop}', 'plan({d:auto,stop,full3R:true}').replace("line('Runner',fmt(p.runner))","(p.full3R?line('Exit','100% at 3R'):line('Runner',fmt(p.runner)))")
html=html.replace('</script>',()=>read('engine/brain.js')+'\n</script>')
if(html.includes('paperRequest')||html.includes('await packet()')||html.includes('WORKER_SECRET'))throw Error('Browser isolation')
new Function(html.split('<script>')[1].split('</script>')[0])
html=html.replace('const delta=closed?a?.delta:state?.observation?.delta','const delta=closed?a?.delta:b?state?.observation?.delta:null')
fs.writeFileSync('public/index.html',html)
