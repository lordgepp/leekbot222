let ownerToken='',tabIndex=0,accountIndex=0,month=new Date().toISOString().slice(0,7),labKey='',heartbeat=0
document.body.classList.add('viewer')
const bearer=()=>({authorization:'Bearer '+ownerToken,'content-type':'application/json'})
function logout(){
 ownerToken='';shownMode='';document.body.classList.add('viewer');$('login').textContent='Owner sign in';$('setupBtn').click()
}
$('login').onclick=()=>{if(ownerToken){logout();$('authNote').textContent='Signed out'}else $('access').hidden=!$('access').hidden}
$('authBox').onsubmit=async e=>{
 e.preventDefault()
 const form=e.currentTarget,create=e.submitter?.value==='create'
 $('authNote').textContent='Checking account…'
 try{
  const r=await fetch(authBase+'/auth/v1/'+(create?'signup':'token?grant_type=password'),{method:'POST',headers:{apikey:publicKey,'content-type':'application/json'},body:JSON.stringify({email:form.elements[0].value,password:form.elements[1].value}),redirect:'error'})
  const answer=await r.json()
  if(!r.ok)throw Error(answer.msg||answer.message||answer.error_description||'Sign-in failed')
  if(create&&!answer.access_token){$('authNote').textContent='Check your inbox for confirmation. Return here to sign in.';return}
  const c=await fetch(api+'/control',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+answer.access_token},body:JSON.stringify({action:'verify'})})
  if(!c.ok)throw Error('Verified owner only. Viewer mode is still active.')
  ownerToken=answer.access_token
  document.body.classList.remove('viewer');$('login').textContent='Sign out';$('access').hidden=true
  $('authNote').textContent='Owner access · sign in again when this session expires.'
 }catch(err){$('authNote').textContent=err.message}
 finally{form.elements[1].value=''}
}
async function serverRequest(url,opt){
 const action=url.split('action=')[1]
 if(action==='tick')return fetch(api+'/state',{cache:'no-store',signal:AbortSignal.timeout(7500)})
 if(!ownerToken)throw Error('Owner only')
 const r=await fetch(api+'/control',{method:'POST',headers:bearer(),body:JSON.stringify({...JSON.parse(opt.body||'{}'),action}),signal:AbortSignal.timeout(13000)})
 if(r.status===403){logout();$('authNote').textContent='Owner session expired. Please sign in again.'}
 return r
}
let chosenMode='',shownMode=''
function entryTerms(p){
 const mode=p.mode||'Unrecorded'
 const prior=mode==='Core'&&p.marginBudget===100&&/^pace-2\.[0-6]\./.test(p.version||'')
 const pct=p.entryBalance>0&&p.marginBudget>0?fmt(100*p.marginBudget/p.entryBalance,2).replace(/0+$/,'').replace(/\.$/,'')+'% at entry':''
 return {name:mode+(prior?' · prior rules':''),allocation:prior?'Fixed $100 budget':pct,
  stop:p.netStop?'Initial SL −'+fmt(p.netStop*100,0)+'%':''}
}
function showModes(s){
 const l=s.limits
 if(!(l?.fixedMargin||l?.marginPct)||!s.presets)return
 if(shownMode!==l.name){chosenMode=shownMode=l.name}
 const cash=cashBalance(s)
 const p=s.position,terms=p&&entryTerms(p)
 const saved=l.fixedMargin??cash*l.marginPct/100
 $('limitNote').textContent=l.name+' · $'+fmt(saved)+' est.'
 $('openTerms').hidden=!p
 $('openTerms').innerHTML=p?'<div class=row><span>Open now · '+terms.name+'</span><b>$'+fmt(p.margin)+' margin</b></div><small>'+[terms.allocation,terms.stop].filter(Boolean).join(' · ')+'</small>':''
 const key=[cash,l.name,!!ownerToken,chosenMode,s.position?.id,l.stopMultiple].join('-')
 if($('modeOptions').dataset.key===key)return
 $('modeOptions').dataset.key=key
 $('modeOptions').innerHTML='<div>'+s.presets.map(m=>{
  const margin=m.fixedMargin??cash*m.marginPct/100
  return '<button type=button data-mode="'+m.name+'" aria-pressed="'+(chosenMode===m.name)+'" '+(!ownerToken?'disabled':'')+'><b>'+m.name+'</b><strong>$'+fmt(margin)+'</strong><span>'+(m.fixedMargin?'Fixed':m.marginPct+'%')+'</span><em>SL −'+(m.stopMultiple??1)*100+'%</em></button>'
 }).join('')+'</div>'
 const m=s.presets.find(x=>x.name===chosenMode)||l
 const budget=m.fixedMargin??cash*m.marginPct/100
 $('modeSummary').innerHTML='<div class=row><span>'+(chosenMode===l.name?'Next trade':'Preview · '+m.name)+' loss at stop</span><b>≈ $'+fmt(budget*(m.stopMultiple??1))+'</b></div><div class=row><span>Full target · +'+fmt(300*m.stopMultiple,0)+'%</span><b class=ok>≈ +$'+fmt(3*budget*m.stopMultiple)+'</b></div><small>Budget updates with cash at entry. Size rounds down to whole lots. '+(s.position?'Open trade keeps its original settings.':'Stops above 100% use extra cash.')+'</small>'
 $('limitForm').querySelector('button').disabled=chosenMode===l.name
}
$('compare').onclick=()=>{buttons[0].click();$('research').scrollIntoView({block:'start',behavior:'smooth'})}
$('unlock').onclick=()=>{if($('access').hidden)$('login').click();$('access').scrollIntoView({block:'center'});$('authBox').elements[0].focus()}
$('modeOptions').onclick=e=>{
 const m=e.target.closest('button')?.dataset.mode
 if(!ownerToken||!m)return
 chosenMode=m;showModes(state);$('modeStatus').textContent=m===state.limits.name?'Saved for next trade':m+' preview · unsaved'
}
$('limitForm').onsubmit=async e=>{
 e.preventDefault()
 try{
  const r=await serverRequest('?action=limits',{body:JSON.stringify({mode:chosenMode})})
  if(!r.ok)throw Error()
  const v=await r.json();$('modeStatus').textContent=v.rejected||v.limits.name+' saved'
  call()
 }catch{$('modeStatus').textContent='Unable to confirm. Check active mode.'}
}
async function downloadHistory(){
 const b=$('save');b.textContent='Exporting…'
 try{
  let after=0,events=[]
  for(;;){
   const r=await fetch(api+'/history?after='+after,{cache:'no-store'})
   if(!r.ok)throw Error()
   const page=await r.json()
   events.push(...page);if(page.length<250)break
   after=page.at(-1).seq
  }
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify({market:'ZEC-USDT-SWAP',snapshot:state,events})],{type:'application/json'}))
  a.download='LeekBot-paper-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 }catch{$('authNote').textContent='Export failed. Retry when connected.'}finally{b.textContent='Export journal'}
}
function serverPulse(){
 const h=state?.runtime,now=Date.now()
 const online=h?.ready&&Math.abs(now-h.checked)<25000&&!failed
 $('online').textContent=online?'● Server online':'● Server unreachable'
 $('online').className=online?'ok':'warn'
 if(!h)return
 $('release').textContent=h.version+' · '+(ownerToken?'Owner':'Read-only')
 $('pulse').textContent='Uptime '+Math.floor(h.uptime/3600)+'h '+Math.floor(h.uptime/60%60)+'m '+h.uptime%60+'s · '+(online?h.feed:'unknown')+' · quote lag '+(h.latency==null?'—':h.latency+' ms')+' · evaluated '+(h.evaluated?time(h.evaluated):'pending')+' · checkpoint '+time(h.saved)
 showModes(state)
 renderLab()
}
const buttons=[...$('labTabs').children]
buttons.forEach((b,i)=>b.onclick=()=>{tabIndex=i;buttons.forEach((x,j)=>x.classList.toggle('active',i===j));labKey='';renderLab()})
function renderLab(){
 if(!state?.research)return
 const rows=state.research
 const key=JSON.stringify([tabIndex,tabIndex===8?state.archive:null,tabIndex===7?[state.trendRows,state.observation?.d]:null,tabIndex===6?[state.stopRows,state.trends?.[2]?.atr,state.quote?.last]:null,accountIndex,month,state.study.round,rows.map(x=>[x.n,x.position,x.lossCount,x.balance,x.lastFilter?.t,x.lastMemory?.t]),state.similar])
 if(key===labKey)return
 labKey=key
 const p=rows[accountIndex],box=$('labView')
 const money=n=>'<span class="'+sign(n)+'">'+fmt(n)+'</span>'
 const select='<select aria-label="Research account" id="acct">'+rows.map((r,i)=>'<option '+(i===accountIndex?'selected':'')+'>'+r.id+' · '+r.name+'</option>').join('')+'</select>'
 if(tabIndex===8){
  const a=state.archive
  if(!a?.scanned){box.textContent='Checking the stored candles…';return}
  const stamp=t=>t?new Date(t).toISOString().slice(0,16).replace('T',' '):'—'
  const rows=a.frames.map(f=>{
   const status=f.error?'Retrying':f.missing?'Repairing':f.checking?'Checking start':f.complete?'Complete':'Downloading'
   return '<tr><td>'+f.bar.replace('utc','')+'</td><td class="'+(f.error||f.missing?'warn':f.complete?'ok':'')+'">'+status+'</td><td>'+fmt(f.n,0)+'</td><td>'+stamp(f.oldest)+'</td><td>'+stamp(f.latest)+'</td><td>'+fmt(f.missing,0)+'</td></tr>'
  })
  box.innerHTML='<h4>OKX · ZEC perpetual · '+fmt(a.frames.reduce((n,f)=>n+(f.n||0),0),0)+' closed candles</h4><table><thead><tr><th>Frame</th><th>History</th><th>Stored</th><th>First UTC</th><th>Last UTC</th><th>Internal gaps</th></tr></thead><tbody>'+rows.join('')+'</tbody></table><p>Database scan · '+stamp(a.scanned)+' UTC · every two minutes. Gaps count missing intervals between the first and last stored candles. Live feed status is shown above the chart.</p>'
  return
 }
 if(tabIndex===7){
  const group=state.trendRows,lab=state.trendStudy,base=group?.find(r=>r.id==='N')
  if(!base||!lab){box.textContent='Waiting for the trend study';return}
  const d=state.observation?.researchSide??state.observation?.d
  box.innerHTML='<h4>Trend tests · '+dt(lab.started)+'</h4><p>Signal side · '+(d?direction(d):'Pending')+' · Matches show aligned frames and the minimum needed. N follows primary rules. Closed trades since this test started.</p>'+
   '<table><thead><tr><th>Strategy</th><th>Matches</th><th>Pace needed</th><th>Open</th><th>Closed</th><th>Net</th><th>vs N</th><th>Win %</th><th>Max DD</th><th>Gaps</th></tr></thead><tbody>'+
   group.map(r=>'<tr>'+[r.id+' · '+r.name,r.count==null?'—':r.count+' (need '+r.needed+')',r.threshold==null?'—':fmt(r.threshold,3)+'×',r.side?direction(r.side):'Flat',r.n,r.n?money(r.net):'—',r!==base&&r.n&&base.n?money(r.net-base.net):'—',r.n?fmt(r.win*100,1):'—',r.n?fmt(r.dd*100,1)+'%':'—',r.gaps].map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+
   '<p>N uses five EMA trends with 0.15% VWAP tolerance. Z uses only EMA. AA requires strict VWAP agreement. AB requires four aligned frames and AC requires three. AH keeps the previous momentum and swing requirements.</p>'+
   '<p>AD requires the hourly trend and a 3m EMA8 reclaim. AE uses AA at 0.8×. AF uses median / mean volume over 20 closed 15m bars, limited to 0.8–1.2×. AG adds the 3m reclaim and adaptive ATR stop to N.</p>'+
   '<p>'+(lab.challenger?'Validating '+lab.challenger+' on 30 future closes per account':'Training · 60 clean closes per account')+' · primary rules stay fixed</p>'+
   group.map(r=>'<div><b>'+r.id+'</b> · '+(r.side?direction(r.side)+' open':r.reason||'Checking')+'</div>').join('')
  return
 }
 if(tabIndex===6){
  const lab=state.stopStudy,group=state.stopRows,base=group?.find(x=>x.id==='N')
  if(!lab||!base){box.textContent='Waiting for the stop tests';return}
  const y=group.find(r=>r.id==='Y'),atr=state.trends?.[2]?.atr,ref=state.quote?.last
  const preview=atr&&ref&&!state.error?Math.max(1,Math.min(1.5,100*atr/ref)):null
  const ratio=r=>r.multiple??({N:state.limits.stopMultiple??1,V:1.25,W:1.5,X:2,Y:preview}[r.id])
  const label={N:'Baseline',V:'Flexible',W:'Extended',X:'Wide',Y:'Adaptive'}
  box.innerHTML='<h4>Stop tests · '+dt(lab.started)+'</h4><p>Y · Adaptive '+(y?.side?'at entry':'preview')+' · ATR(14) '+fmt(y?.atr??atr)+' USDT · '+(ratio(y)?'−'+fmt(100*ratio(y),1)+'%':'Pending')+'</p>'+
   '<table><thead><tr><th>Account</th><th>Initial stop</th><th>Open</th><th>Stop price</th><th>Extra USDT</th><th>Closed</th><th>Net</th><th>vs N</th><th>Win %</th><th>Max DD</th><th>Gaps</th></tr></thead><tbody>'+
   group.map(r=>'<tr>'+[r.id+' · '+label[r.id],ratio(r)?'−'+fmt(100*ratio(r),1)+'%':'—',r.side?direction(r.side)+(r.first?' · runner':''):'Flat',r.side?fmt(r.stop):'—',r.side&&!r.first?fmt(r.reserve):'—',r.n,r.n?money(r.net):'—',r!==base&&r.n&&base.n?money(r.net-base.net):'—',r.n?fmt(r.win*100,1):'—',r.n?fmt(100*r.dd,1)+'%':'—',r.gaps].map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+
   '<p>Y uses twice the 14-bar average true range on closed 15m candles. The net loss budget locks at entry between 100% and 150% of initial margin. Preview uses the last price. The runner stop moves to entry.</p>'+
   '<p>N mirrors LeekBot. These paper simulations exclude liquidation and reserve extra balance for wider stops. Closed results since the test began. Each account can take its next signal once flat.</p>'+
   '<p>'+(lab.challenger?'Validating '+lab.challenger+' on 30 future closes per account':'Training · 60 clean closes per account')+' · no automatic changes to LeekBot</p>'
  return
 }
 if(tabIndex===5){
  const group=rows.filter(r=>'NOQRSTU'.includes(r.id)),base=group.find(r=>r.id==='N'),lab=state.entryStudy
  if(!lab||!base){box.textContent='Waiting for the comparison accounts';return}
  const rule={N:'Current primary rules with fresh capital',O:'Touch and reclaim the prior 3m EMA8 within half an ATR',Q:'Sweep the prior ten 3m bars and close back inside the level',R:'Block a losing zone ±0.3% for two hours unless a fresh 10-bar breakout confirms',S:'Hold the entire position until an opposite closed 15m trend or initial stop',T:'Isolated estimate · 0.4% maintenance + 0.05% close fee',U:'Prior simulator · 0.95% adverse mark move'}
  box.innerHTML='<h4>Matched forward test · '+dt(lab.started)+'</h4><p>2,000 USDT each · closed trades only · N mirrors LeekBot. N through S use the selected mode’s stop without liquidation. T and U can liquidate first.</p>'+
   '<table><thead><tr><th>Strategy</th><th>Open</th><th>Closed</th><th>Win %</th><th>Net</th><th>vs N</th><th>Drawdown</th><th>Gaps</th></tr></thead><tbody>'+
   group.map(r=>'<tr>'+[r.id+' · '+r.name,r.position?direction(r.position):'Flat',r.n,r.n?fmt(r.win*100,1):'—',r.n?money(r.net):'—',r!==base&&r.n&&base.n?money(r.net-base.net):'—',r.n?fmt(r.dd*100,1)+'%':'—',r.gaps].map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+
   '<p>'+(lab.challenger?'Validating '+lab.challenger+' on 30 future closes per account':'Training · 60 clean closes per account')+' · research only</p>'+
   group.map(r=>'<p><b>'+r.id+'</b> · '+rule[r.id]+(r.lastFilter?'<br>Last block · '+dt(r.lastFilter.t)+' · '+r.lastFilter.reason:'')+'</p>').join('')
  return
 }
 if(tabIndex===4){
  const control=rows.find(x=>x.id==='G')
  if(!control||!state.trial){box.textContent='Waiting for the research worker';return}
  const variants=rows.filter(r=>'GHIJKLM'.includes(r.id))
  const rule={G:'Legacy matched control',H:'3 min before reversing',I:'3 consecutive 15s windows of aligned taker volume',J:'Reject opposing wicks ≥40% of candle range',K:'Skip moves ≥1.5× prior 14-bar ATR from open',L:'Wait 1–5 min after a reversal signal or losing retry',M:'Requires all five filters'}
  const memory=variants.filter(r=>r.lastMemory).map(r=>{
   const x=r.lastMemory,m=x.decision.memory
   return '<p>'+r.id+' · '+dt(x.t)+' · '+x.reason+' after '+m.previousId.slice(0,8)+' ('+resultAmount(m.previousNet)+' USDT). '+m.count+' clean examples · '+(m.count<5?'initial wait':'mean '+resultAmount(m.mean)+' USDT')+'</p>'
  }).join('')
  box.innerHTML='<h4>Forward test · '+dt(state.trial.started)+'</h4>2,000 USDT each · closed net compared with G · open trades excluded'+
   '<table><thead><tr><th>Test</th><th>Closed</th><th>Net</th><th>vs G</th><th>Open</th></tr></thead><tbody>'+
   variants.map(r=>'<tr><td>'+r.id+' · '+r.name+'</td><td>'+r.n+'</td><td>'+money(r.net)+'</td><td>'+(r.id==='G'?'—':money(r.net-control.net))+'</td><td>'+(r.position?direction(r.position):'Flat')+'</td></tr>').join('')+'</tbody></table>'+
   '<h4>Trade memory</h4>'+(memory||'No memory blocks yet.')+
   '<p>After 5 comparable clean primary trades, use the last 20. Negative mean waits 5 min, positive waits 1 min. Otherwise wait 3 min after a stop, 2 after another loss or 1 after a gain.</p>'+
   '<h4>Rules and most recent blocks</h4>'+variants.slice(1).map(r=>'<p><b>'+r.id+'</b> · '+rule[r.id]+(r.lastFilter?'<br>'+dt(r.lastFilter.t)+' · '+r.lastFilter.reason:'')+'</p>').join('')+
   '<p>Research preference '+state.trial.current+' · '+(state.trial.challenger?'Validating '+state.trial.challenger+' on 30 future closes per arm':'Training on 60 clean closes per arm')+' · primary unchanged</p>'
  return
 }
 if(tabIndex===0){
  const cols=['Account','Open','Losses today','Trades','Wins %','Net','PF','EV','Max DD','Avg win','Avg loss','Loss run','Long','Short','Fees','Funding','Net / SD','Gaps']
  box.innerHTML='<table><thead><tr>'+cols.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+[r.id+' · '+r.name,r.position?direction(r.position):'Flat',(r.lossCount||0),r.n,r.n?fmt(r.win*100,1):'—',money(r.net),fmt(r.pf),fmt(r.mean),fmt(100*r.dd,1)+'%',fmt(r.avgWin),fmt(r.avgLoss),r.maxStreak,money(r.bySide.Long),money(r.bySide.Short),fmt(r.fees),fmt(r.funding),fmt(r.riskAdjusted),r.gaps].map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table><small>Scroll sideways for all metrics. Closed USDT results · PF = profit factor · EV = mean net per trade · DD = closed equity drawdown · Net / SD = mean divided by sample deviation. F requires 20% pace growth over 30–60s and 1.0× pace.</small>'
 }else if(tabIndex===1){
  const a=p.curve,low=Math.min(...a),high=Math.max(...a)
  const points=a.map((v,i)=>(6+688*i/Math.max(a.length-1,1))+','+(high===low?85:160-150*(v-low)/(high-low))).join(' ')
  box.innerHTML=select+' · Closed balance '+fmt(p.balance)+' USDT'+(a.length>1?'<svg viewBox="0 0 700 170" preserveAspectRatio="none"><polyline points="'+points+'" fill="none" stroke="#b99aff" stroke-width="3"/></svg>Low '+fmt(low)+' · High '+fmt(high):'<p>Equity curve starts after the first closed trade.</p>')+'<h4>Net by entry hour · UTC</h4>'+Array.from({length:24},(_,i)=>String(i).padStart(2,'0')+'h '+(i in p.hours?money(p.hours[i]):'—')).join('　')
 }else if(tabIndex===2){
  const day=new Date(month+'-01T00:00Z')
  const count=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()+1,0)).getUTCDate()
  box.innerHTML=select+' <button id=prevMonth>‹</button> '+month+' <button id=nextMonth>›</button><h4>Realized USDT by close date</h4><div class=calendar>'+['Su','Mo','Tu','We','Th','Fr','Sa'].map(x=>'<b>'+x+'</b>').join('')+'<i></i>'.repeat(day.getUTCDay())+Array.from({length:count},(_,i)=>{const n=p.daily[month+'-'+String(i+1).padStart(2,'0')];return '<span class="'+sign(n)+'"><b>'+(i+1)+'</b>'+fmt(n)+'</span>'}).join('')+'</div>'
  for(const id of ['prevMonth','nextMonth'])$(id).onclick=()=>{day.setUTCMonth(day.getUTCMonth()+(id==='nextMonth'?1:-1));month=day.toISOString().slice(0,7);renderLab()}
 }else{
  const s=state.study
  box.innerHTML='<h4>Walk-forward review '+(s.round+1)+'</h4>Research preference '+s.current+' · '+(s.challenger?'Testing '+s.challenger+' on 30 new trades per account':'Training · 60 eligible closes per account')+'<p>Trade gaps and missing funding are excluded. The 1.0× primary rule remains fixed.</p><h4>Similar earlier setups · current signal</h4>'+((state.similar||[]).map(x=>line(dt(x.t)+' · distance '+fmt(x.dist,3),fmt(x.net)+' USDT',sign(x.net))).join('')||'No qualifying historical matches yet.')
 }
 if($('acct'))$('acct').onchange=e=>{accountIndex=e.target.selectedIndex;renderLab()}
}

// Keep the original settlement ledger intact. On final close the engine
// includes all fills, fees and funding once and clears the open position.
function cashDelta(p){
 return p ? p.gross-p.fees+(p.funding||0) : 0
}
function cashBalance(s){return s.balance+cashDelta(s.position)}
let clockSample=null
function sampleClock(s,start){
 const t=performance.now(),stamp=Number.isFinite(s.runtime?.latency)&&s.quote?s.quote.ts+s.runtime.latency:s.runtime?.checked
 if(Number.isFinite(stamp)&&(!clockSample||stamp>clockSample.stamp))
  clockSample={stamp,base:stamp+Math.max(0,t-start),when:t,local:Date.now()}
}
function quoteClock(){
 const a=clockSample
 return a?a.base+Math.max(0,performance.now()-a.when,Date.now()-a.local):Date.now()
}
function cashView(s,net){
 const p=s.position,cash=cashBalance(s),remaining=p?(net==null?null:net-cashDelta(p)):0
 const closed=s.balance-s.startingBalance
 const eq=remaining==null?null:cash+remaining
 $('cashView').innerHTML='<span>Cash <b>$'+fmt(cash)+'</b></span><span>Est. equity <b class=equity>'+(eq==null?'—':'$'+fmt(eq))+'</b></span>'
 const amount=v=>v==null?'—':resultAmount(v)+' USDT'
 $('mathRows').innerHTML=line('Total paper capital',fmt(s.startingBalance)+' USDT')+line('Closed trades · net',amount(closed))+
 (p?line('Open trade · booked fills, fees & funding',amount(cashDelta(p))):'')+
 line('Account realized P&L',amount(cash-s.startingBalance))+
 (p?line('Remaining P&L at estimated exit',amount(remaining)):'')
 $('cashNote').textContent='Cash includes deposits and realized P&L. Equity adds the remaining estimated P&L. '+(p?'The open trade total already includes its booked amounts and estimated exit costs. ':'')+(p?.gap?'Earlier feed gap recorded.':'')
 $('balance').textContent=fmt(cash)
 money('net',closed)
 money('pnl',p?net:0)
 const f=p?.fills?.find(x=>x.why==='Target')
 const el=$('partialFill')
 el.hidden=!f
 if(!el.hidden){
  const key=[p.id,f.t,p.left,p.funding,p.fees,p.gap].join('|')
  if(el.dataset.fill!==key){
   el.dataset.fill=key
   el.innerHTML='<details><summary>✓ First target filled · '+fmt(100*f.qty/p.size,0)+'% closed · '+resultAmount(cashDelta(p))+' USDT booked</summary>'+
    line('First target filled',usdSize(f.qty,f.fill)+' at '+fmt(f.fill))+
    line('Gross profit',resultAmount(p.gross)+' USDT')+line('Fees paid','−'+fmt(p.fees,4))+
    line('Funding',resultAmount(p.funding))+line('Remaining target',fmt(p.runner))+
    line('Feed gap',p.gap?'Yes':'No')+'<small>Counted as a win or loss once the remaining position closes.</small></details>'
  }
 }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){status();call()}})

function resultAmount(n){
 return (n>0?'+':n<0?'−':'')+fmt(Math.abs(n),n!==0&&Math.abs(n)<.005?4:2)
}
function historyCard(x,partial=null){
 const open=!!partial,n=open?cashDelta(x):x.net
 const tone=n>0?'gain':n<0?'loss':'even'
 const badge=open?(n>0?'Partial gain':n<0?'Partial loss':'Partial exit'):(n>0?'Win':n<0?'Loss':'Break-even')
 const arrow=n>0?'M5 15L15 5M6 5H15V14':n<0?'M5 5L15 15M6 15H15V6':'M4 10H16'
 const when=dt(open?partial.t:x.exit)
 const note=open?fmt(100*partial.qty/x.size,0)+'% closed · '+usdSize(x.left,x.e)+' open at entry':x.why+(x.gap?' · Feed gap':'')
 const sub=open?'Net so far':x.margin>0?resultAmount(100*n/x.margin)+'% on margin':'Net P&L'
 return '<span class="outcome '+tone+'"><span class=outIcon aria-hidden=true><svg width="20" height="20" viewBox="0 0 20 20"><path d="'+arrow+'" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>'+
  '<span class=outBody><span><strong>'+badge+'</strong> <b>'+direction(x.d)+' · '+(x.leverage||50)+'×</b></span><small>'+when+' · '+note+'</small></span>'+
  '<span class=outMoney><b>'+resultAmount(n)+' <span>USDT</span></b><small>'+sub+'</small></span><span class=outCaret aria-hidden=true>⌄</span></span>'
}
function historyScore(s){
 const r=s.research?.find(a=>a.id==='P')
 const total=r?.n??s.trades.length,wins=r?.wins??s.trades.filter(t=>t.net>0).length
 const net=r?.net??s.balance-s.startingBalance
 const losses=s.trades.filter(t=>t.net<0).length
 return '<span>'+total+' closed</span><span class=ok>'+wins+(wins===1?' win':' wins')+'</span>'+
 (total===s.trades.length?'<span class=bad>'+losses+(losses===1?' loss':' losses')+'</span>':'')+
 (total?'<span>'+fmt(100*wins/total,1)+'% win rate</span>':'')+
 '<span class=outTotal>Closed net <b class="'+sign(net)+'">'+resultAmount(net)+' USDT</b></span>'
}

// ZEC-USDT perpetual. Dollar estimates assume USDT parity and never affect fills.
function usdSize(qty,price){
 return Number.isFinite(qty)&&Number.isFinite(price)&&price>0?'$'+fmt(qty*price,2):'—'
}
function showPositions(p,m,q,t){
 const cards=[]
 for(const [name,v] of [['LeekBot',p],['Manual',m&&{...m,left:m.size,gross:0,fees:m.fee}]]){
  if(!v)continue
  const n=failed||state?.error||!Number.isFinite(q?.last)?null:netNow(v,q,t)
  const known=Number.isFinite(n),tone=!known?'wait':n>0?'up':n<0?'down':'even'
  const label=!known?'Quote delayed':n>0?'↗ In profit':n<0?'↘ In loss':'Break-even'
  const target=v.first?v.runner:v.tp
  const pct=px=>Math.max(0,Math.min(100,100*(px-v.stop)/(target-v.stop)))
  const here=known?pct(q.last):0,entry=pct(v.e)
  const field=(title,value)=>'<div><small>'+title+'</small><b>'+value+'</b></div>'
  const track=known&&Number.isFinite(entry)&&Number.isFinite(here)?'<div class=tradeTrack aria-hidden=true><i style="left:'+Math.min(here,entry)+'%;width:'+Math.abs(here-entry)+'%"></i><u style="left:'+entry+'%"></u><b style="left:'+here+'%"></b></div>':''
  cards.push('<article class="liveTrade '+tone+'">'+
   '<div class="row tradeTag"><strong>● OPEN POSITION</strong><span>'+name+(v===p?' · '+entryTerms(v).name:'')+' · '+dt(v.opened)+'</span></div>'+
   '<div class=heroLine><div><div class=contract>ZEC / USDT <span>'+direction(v.d)+' '+(v.lev||50)+'×</span></div>'+
   '<div class=tradeVerdict>'+label+'</div></div>'+
   '<div class=heroMoney><small>Net P&amp;L if closed now · est.</small><strong>'+(known?resultAmount(n)+' <em>USDT</em>':'—')+'</strong>'+
   '<span>'+(known&&v.margin>0?resultAmount(100*n/v.margin)+'% on initial margin':'Live estimate paused')+'</span></div></div>'+
   '<div class=liveMetrics>'+field('Entry',fmt(v.e))+field('Last price',known?fmt(q.last):'—')+field('Size · USD est.',known?usdSize(v.left,q.last):'—')+field('Initial margin',usdSize(v.margin,1))+'</div>'+
   track+'<div class="row tradeEnds"><span>Stop <b>'+fmt(v.stop)+'</b></span><small>'+(v.first?'Runner active':v.d===1?'Long ↑':'Short ↓')+'</small><span>'+(v.first?'Runner':'Target')+' <b>'+fmt(target)+'</b></span></div></article>')
  if(v===p)cards.push(holdPanel(v,known))
 }
 const markup=cards.join('')||'<div class=flatTrade><strong>'+(state?'No open positions':'Loading positions…')+'</strong><span>'+(state?(state.paused?'Bot paused':failed||state.error?'Feed delayed':'Watching ZEC / USDT'):'')+'</span></div>'
 if($('posRows').innerHTML!==markup)$('posRows').innerHTML=markup
}

let olderTrades=[],olderEnd,loadingOlder=false,olderFailure=false
async function loadOlder(){
 if(loadingOlder||!olderEnd)return
 loadingOlder=true
 try{
  const res=await fetch(api+'/primary-archive?end='+olderEnd,{cache:'no-store',signal:AbortSignal.timeout(12000)})
  if(!res.ok)throw Error()
  const page=await res.json()
  if(!(page.next<olderEnd)||!page.rows.length)throw Error()
  olderTrades.push(...page.rows);olderEnd=page.next;olderFailure=false
 }catch{olderFailure=true}
 finally{loadingOlder=false;render()}
}
function renderLedger(s,card){
 const journal=$('journal'),summary=$('summaryLine'),note=$('versionNote')
 const version=s.runtime.version
 const label=v=>/^pace-\d+\.\d+\.\d+$/.test(v)?'v'+v.slice(5):'Legacy'
 const score=trades=>historyScore({trades,balance:trades.reduce((a,x)=>a+x.net,0),startingBalance:0})
 const count=s.historySize??s.trades.length
 // The cursor indexes closes from oldest to newest. Keep the rolling page in sync.
 if(olderEnd===undefined)olderEnd=Math.max(0,count-s.trades.length)
 if(count-s.trades.length>olderEnd+olderTrades.length){
  olderEnd=count-s.trades.length;olderTrades=[]
 }
 const rows=s.trades.concat(olderTrades)
 const current=rows.filter(x=>x.version===version),past=rows.filter(x=>x.version!==version)
 $('trades').textContent='Current '+label(version)
 summary.hidden=view!=='trades'
 note.textContent=view==='events'?'':view==='versions'?'Previous strategies · grouped by version at entry':label(version)+' · closed trades only'
 if(view==='trades')summary.innerHTML=score(current)
 const key=[view,version,count,rows.length,olderFailure].join('/')
 if(view!=='events'&&journal.dataset.ledger===key)return
 journal.dataset.ledger=key
 if(view==='events'){
  journal.innerHTML=s.log.map(x=>'<div class=line><span>'+dt(x.t)+'</span><b>'+x.what+'</b><span>'+x.detail+'</span></div>').join('')||'<p>No decisions yet.</p>'
  return
 }
 if(view==='trades')journal.innerHTML=current.map(card).join('')||'<p class=muted>No closed trades on '+label(version)+' yet. Earlier results are in Past versions.</p>'
 else{
  const groups=new Map()
  for(const x of past){if(!groups.has(x.version))groups.set(x.version,[]);groups.get(x.version).push(x)}
  journal.innerHTML=[...groups].map(([v,list])=>'<section class=ledgerGroup><h4>'+label(v)+'</h4><div class=ledgerScore>'+score(list)+'</div>'+list.map(card).join('')+'</section>').join('')||'<p>No previous versions loaded.</p>'
 }
 if(olderEnd){
  const more=document.createElement('button')
  more.textContent=(olderFailure?'Retry older trades':'Load older trades')+' · '+olderEnd+' remaining • totals for loaded trades'
  more.onclick=loadOlder;journal.append(more)
 }
}

function holdPanel(p,known){
 const h=state?.hold
 const ready=known&&h?.id===p.id&&Math.abs(quoteClock()-h.t)<10000
 const head='<div class="row"><strong>HOLD · RESEARCH</strong><a href="#capture">Compare exits ↗</a></div>'
 if(!ready)return '<section class="hold35">'+head+'<small>Waiting for fresh position checks</small></section>'
 const clean=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;')
 return '<section class="hold35">'+head+'<b class="'+(h.reversal?'bad':h.healthy?'ok':'')+'">'+clean(h.classification)+'</b>'+
 '<div class="holdChecks">'+h.tests.map(([k,v])=>'<span><i class="'+(v==null?'':v?'ok':'bad')+'">'+(v==null?'…':v?'✓':'×')+'</i>'+clean(k)+'</span>').join('')+'</div>'+
 '<small>15s + 60s flow · 5m is context only. Strategy G keeps its original stop and target.</small></section>'
}
