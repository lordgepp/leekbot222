let ownerToken='',tabIndex=0,accountIndex=0,month=new Date().toISOString().slice(0,7),labKey='',heartbeat=0
document.body.classList.add('viewer')
const bearer=()=>({authorization:'Bearer '+ownerToken,'content-type':'application/json'})
function logout(){
 ownerToken='';document.body.classList.add('viewer');$('login').textContent='Owner sign in';$('setupBtn').click()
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
$('limitForm').onsubmit=async e=>{
 e.preventDefault()
 const f=Object.fromEntries(new FormData(e.currentTarget))
 try{
  const r=await serverRequest('?action=limits',{body:JSON.stringify({risk:+f.risk,daily:+f.daily,streak:+f.streak})})
  if(!r.ok)throw Error()
  const v=await r.json();$('capitalNote').textContent=v.rejected||'Risk limits saved'
 }catch{$('capitalNote').textContent='Unable to save limits'}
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
 if(state.limits){
  const l=state.limits
  $('limitNote').textContent='Cap '+fmt(l.risk)+' USDT or 1% · day '+fmt(l.daily)+' USDT · '+l.streak+' losses'
  if(!$('limitForm').dataset.set){for(const k of Object.keys(l))$('limitForm').elements[k].value=l[k];$('limitForm').dataset.set='1'}
 }
 renderLab()
}
const buttons=[...$('labTabs').children]
buttons.forEach((b,i)=>b.onclick=()=>{tabIndex=i;buttons.forEach((x,j)=>x.classList.toggle('active',i===j));labKey='';renderLab()})
function renderLab(){
 if(!state?.research)return
 const rows=state.research
 const key=JSON.stringify([tabIndex,accountIndex,month,state.study.round,rows.map(x=>[x.n,x.position,x.balance]),state.similar])
 if(key===labKey)return
 labKey=key
 const p=rows[accountIndex],box=$('labView')
 const money=n=>'<span class="'+sign(n)+'">'+fmt(n)+'</span>'
 const select='<select aria-label="Research account" id="acct">'+rows.map((r,i)=>'<option '+(i===accountIndex?'selected':'')+'>'+r.id+' · '+r.name+'</option>').join('')+'</select>'
 if(tabIndex===0){
  const cols=['Account','Open','Trades','Wins %','Net','PF','EV','Max DD','Avg win','Avg loss','Loss run','Long','Short','Fees','Funding','Net / SD','Gaps']
  box.innerHTML='<table><thead><tr>'+cols.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+[r.id+' · '+r.name,r.position?direction(r.position):'Flat',r.n,r.n?fmt(r.win*100,1):'—',money(r.net),fmt(r.pf),fmt(r.mean),fmt(100*r.dd,1)+'%',fmt(r.avgWin),fmt(r.avgLoss),r.maxStreak,money(r.bySide.Long),money(r.bySide.Short),fmt(r.fees),fmt(r.funding),fmt(r.riskAdjusted),r.gaps].map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table><small>Scroll sideways for all metrics. Closed USDT results · PF = profit factor · EV = mean net per trade · DD = closed equity drawdown · Net / SD = mean divided by sample deviation. F requires 20% pace growth over 30–60s and 1.0× pace.</small>'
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
  box.innerHTML='<h4>Walk-forward review '+(s.round+1)+'</h4>Research preference '+s.current+' · '+(s.challenger?'Testing '+s.challenger+' on 30 new trades per account':'Training · 60 eligible closes per account')+'<p>Trade gaps and missing funding are excluded. The 1.0× primary rule remains fixed.</p><h4>Similar earlier setups · latest primary entry</h4>'+((state.similar||[]).map(x=>line(dt(x.t)+' · distance '+fmt(x.distance,3),fmt(x.net)+' USDT',sign(x.net))).join('')||'No qualifying historical matches yet.')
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
 const signed=n=>(n>0?'+':'')+fmt(n)
 const cell=(title,n,cls='')=>'<div><small>'+title+'</small><b class="'+cls+'">'+fmt(n)+'</b></div>'
 $('cashView').innerHTML=cell('Balance · USDT',cash)+cell('Realized P&L',cash-s.startingBalance,sign(cash-s.startingBalance))+cell('Open only · est.',remaining,sign(remaining))+cell('Equity · est.',remaining==null?null:cash+remaining,'equity')
 $('cashNote').textContent=(remaining==null?'Quote delayed · live estimates paused. ':'')+'Balance includes partial exits, fees paid and funding.'+(p?.gap?' Earlier feed gap recorded.':'')
 $('balance').textContent=fmt(cash)
 money('net',cash-s.startingBalance)
 money('pnl',remaining)
 const f=p?.fills?.find(x=>x.why==='Target')
 const el=$('partialFill')
 el.hidden=!f||view!=='trades'
 if(!el.hidden){
  el.innerHTML='<strong>✓ First target filled · '+direction(p.d)+' · '+fmt(100*f.qty/p.size,0)+'% closed</strong><b class="'+sign(cashDelta(p))+'">'+signed(cashDelta(p))+' USDT net so far</b><div>'+dt(f.t)+' · '+fmt(f.qty)+' ZEC at '+fmt(f.fill)+' · '+fmt(p.left)+' ZEC still open</div><div>Gross '+signed(p.gross)+' · Fees −'+fmt(p.fees)+' · Funding '+signed(p.funding||0)+'</div>'
 }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){status();call()}})
