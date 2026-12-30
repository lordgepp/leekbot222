const frames=['1Dutc','1H','30m','15m']
let side=1,closed=false,connected=false
function pick(a,b,on){
 $(a).setAttribute('aria-pressed',String(on))
 $(b).setAttribute('aria-pressed',String(!on))
}
function switchView(show){
 $('botConfig').hidden=!show
 pick('setupBtn','deskBtn',show)
 $('setupPane').hidden=!show
 $('deskPane').hidden=show
 if(show&&!connected){connected=true;socket('business',frames.map(k=>'candle'+k))}
 if(show)display()
 else render()
}
$('deskBtn').onclick=()=>switchView(false)
$('setupBtn').onclick=()=>switchView(true)
for(const [id,d] of [['seeLong',1],['seeShort',-1]])$(id).onclick=()=>{side=d;display()}
for(const id of ['nowBtn','thenBtn'])$(id).onclick=()=>{closed=id==='thenBtn';display()}
$('explain').onclick=()=>{
 const on=$('setupPane').classList.toggle('rules')
 $('explain').textContent=on?'Hide rules':'Show rules'
 $('explain').setAttribute('aria-pressed',String(on))
}
const head=t=>'<h3>'+t+'</h3>'
function item(name,value,pass,hint=''){
 const cls=pass==null?'wait':pass?'ok':'bad'
 return '<div class="checkItem"><span>'+name+'</span><b class="'+cls+'">'+value+'</b><i class="'+cls+'" aria-label="'+(pass==null?'Pending':pass?'Passed':'Failed')+'">'+(pass==null?'…':pass?'✓':'×')+'</i>'+(hint?'<small>'+hint+'</small>':'')+'</div>'
}
const labels=['1Dutc','1H','30m','15m']
function snapshot(){
 const t=Date.now(),packet=fastPacket(t)
 try{
  const a=liveSignal(packet,t)
  if(!a)return null
  return {packet,a}
 }catch{return null}
}
let lastSent=0
function react(){
 const t=Date.now()
 if(busy||submitting||!state||state.paused||state.position||t-lastSent<400||state.lastDecision>=bucket(t)+B)return
 const probe=snapshot()
 if(!probe||probe.a.pace<1)return
 lastSent=t
 call()
}
if(typeof window!=='undefined'){
 connected=true
 socket('business',labels.map(k=>'candle'+k))
 window.currentProbe=snapshot
 window.checkEntry=react
}

function option(name,value,pass,hint){
 return item(name,value,pass,hint).replace('class="checkItem"','class="checkItem optional"').replace('>×<','>–<')
}
function display(){
 if($('setupPane').hidden)return
 pick('seeLong','seeShort',side===1);pick('thenBtn','nowBtn',closed)
 const now=Date.now(),end=bucket(now),s=state,a=s?.signal?.end===end?s.signal:null,d=side,long=d>0
 const q=quote(),fresh=q&&Math.abs(now-q.ts)<18000&&q.ask>=q.bid&&q.bid>0
 const b=book[end],hist=historyData?.end===end?historyData.sets:null
 const bars=frames.map((k,i)=>{
  const ms=B*[96,4,2,1][i],cut=Math.floor(end/ms)*ms,live=liveBars[k]
  if(!hist)return null
  const arr=hist[i].map(candle).reverse()
  if(arr.length!==60||arr.some((y,j)=>!validCandle(y)||y.t!==cut-(60-j)*ms))return null
  if(closed||i!==3)return arr
  return live?.t===cut&&now-live.seen<20000?arr.slice(1).concat(live):null
 })
 const f=bars.map((r,i)=>closed?a?.f[i]:r?feature(r):null)
 const arr=closed?a?.bars:bars[3],x=arr?.at(-1),v=f[3],pat=x&&v?patterns(arr,v,d):null
 const matches=f.filter(z=>z?.d===d).length
 const known=f.filter(Boolean).length
 const must=f.slice(0,2).some(z=>z&&z.d!==d)?false:f[0]&&f[1]?true:null
 const three=matches>=3?true:matches+4-known<3?false:null
 let trend=head('03 / Trend · context only')
 for(const i of [3,2,1,0]){
  const z=f[i],moving=!closed&&i===3
  trend+=item(['Daily','1h','30m','15m'][i]+(moving?' · forming':' · closed'),z?(z.d===1?'↑ Up':z.d===-1?'↓ Down':'Mixed'):'No bar',z?z.d===d:null,z?'EMA 8 / 20 · '+fmt(z.fast)+' / '+fmt(z.slow)+' · VWAP '+fmt(z.vw):'Missing or stale candle')
 }
 $('setupTrend').innerHTML=trend+item('Daily + 1h',must==null?'No bar':must?'Aligned':'Mismatch',must,'Both required. Up needs EMA 8 above EMA 20, close above 20-bar VWAP and the close three bars ago, and a nonnegative swing score. Down reverses these. The swing score compares the last five highs and lows to the preceding five.')+item('At least 3 of 4',matches+' / 4',three,'Daily and hourly must agree with at least one of 15m or 30m.')
 const stats=closed?a?.observed||(a?.delta==null?book[end-B]:null):b
 const tape=stats&&[stats.buy,stats.sell].every(n=>Number.isFinite(n)&&n>=0)&&stats.buy+stats.sell>0
 const delta=closed&&a?.delta!=null?a.delta:tape?stats.buy-stats.sell:null
 const probe=typeof window!=='undefined'?snapshot():null
 const threshold=(closed?a?.threshold:null)??s?.lab?.level??1
 const pace=closed?v?.rv:probe?.a.pace
 const rv=pace!=null?pace>=threshold:null,flow=delta==null?null:delta*d>0
 const full=closed?a?.gates['Verified inputs']:probe?true:null
 const signed=(n,m)=>n==null?'No sample':(n>0?'+':'')+(n!==0&&Math.abs(n)<.5*10**-m?n.toPrecision(2):fmt(n,m))
 const age=!closed&&stats?.tradeTime?Math.max(0,Math.floor((now-stats.tradeTime)/1000)):null
 const partial=closed?!full:!stats?.full
 const tag=(partial?' · partial':'')+(age>=10?' · '+age+'s old':'')
 const ratio=tape?100*stats.buy/(stats.buy+stats.sell):0
 const vol=pace!=null?(pace<threshold&&pace>=threshold-.0005?'&lt;'+fmt(threshold,3):fmt(pace,3))+'×':'No bar'
 $('setupFlow').innerHTML=head('01 / Automatic entry')+
 item('Volume pace ≥ '+threshold.toFixed(1)+'×',vol,rv,'Current volume vs the average of 20 prior bars scaled to time elapsed. During minute one we use a full minute as the baseline.'+(x?' Current volume '+fmt(x.v,0):''))+
 (!closed&&v&&now>end?'<div class=ruleNote>Raw volume '+fmt(v.rv,3)+'× · '+fmt(100*(now-end)/B,0)+'% elapsed</div>':'')+
 item('Taker delta'+tag,signed(delta,Number.isInteger(delta)?0:2),flow,'Buy contracts minus sell contracts. Fresh observed buys select long and sells select short. If tied or older than 10 seconds, use candle direction.')+
 (tape?'<div class=pressure><div><div class=tape><span class=ok>Buy '+fmt(stats.buy,Number.isInteger(stats.buy)?0:2)+'</span><span class=bad>Sell '+fmt(stats.sell,Number.isInteger(stats.sell)?0:2)+'</span></div><div class=split><div style="width:'+ratio+'%"></div></div></div><i class="'+(flow?'ok':'bad')+'" aria-label="Buy and sell pressure">'+(flow?'✓':'×')+'</i></div>':'')+
 item('Exchange candle',closed?(a?'Closed':'Pending'):probe?'Current':'Syncing',closed?!!a:probe?true:null,'The exchange provides cumulative volume, including trades before you opened the page.')+
 (closed?'':s?.position?item('Entry side',direction(s.position.d),true)+
 item('Pace at entry',s.position.signal?.pace!=null?fmt(s.position.signal.pace,3)+'×':'Legacy',true)+
 '<div class=ruleNote>'+s.position.setup+' · current pressure may have changed</div>':item('Auto side',probe?.a.d?direction(probe.a.d):'Pending',probe?.a.d?true:null)+
 '<div class=ruleNote>'+(probe?.a.setup||'Reading exchange volume')+' · trend and patterns are context only</div>')
 const color=x?(x.c-x.o)*d>0:null,trigger=pat?!!pat.setup&&color:null
 $('setupPrice').innerHTML=head('04 / Patterns · context only')+
 item('Pattern',pat?trigger?pat.setup:!color?(long?'Need green candle':'Need red candle'):'Need one pattern':'No bar',trigger,'For review only.')+
 '<div class="ruleNote">'+(long?'Price above open':'Price below open')+' and patterns are optional.</div>'+
 item(closed?(long?'Close > open':'Close < open'):(long?'Price > open':'Price < open'),x?fmt(x.c)+' / '+fmt(x.o):'No bar',color,'First number is the latest price or final close. The second is the 15m opening price.')+
 option('Breakout · 25 bars '+(long?'↑':'↓'),fmt(pat?.bound),pat?.breakout,'Finish '+(long?'above the highest high':'below the lowest low')+' of the previous 25 completed 15m candles.')+
 option('Retest',fmt(pat?.level),pat?.retest,'Previous 15m close broke the preceding four-bar range. This bar touches the level and moves back beyond it. No minimum hold time.')+
 option('VWAP bounce',fmt(v?.vw),pat?.reject,'VWAP is the volume-weighted average of typical prices over 20 bars. '+(long?'Dip below it and finish above.':'Trade above it and finish below.'))+
 option('Pullback',fmt(pat?.prior),pat?.pull,'The previous candle must be '+(long?'red. Finish above its high':'green. Finish below its low')+'.')
 const reset=s?.day!==Math.floor(now/86400000),lost=reset?0:s.lost,streak=reset?0:s.streak
 const risk=s?lost<30&&streak<3&&s.balance>0:null
 const auto=probe?.a.d
 const stop=auto&&fresh?(auto>0?q.ask:q.bid)*(1+auto*.0004)*(1-auto*.004):null
 const budget=s?Math.min(5,30-lost,s.balance*.01):0
 const ready=s&&fresh&&stop!=null&&risk
 const proposed=ready?plan({d:auto,stop},q,budget):null
 const engine=s?!!(!failed&&!s.error&&s.quote&&s.quote.bid>0&&s.quote.ask>=s.quote.bid&&s.quote.mark>0&&[s.quote.ts,s.quote.mt].every(t=>Math.abs(now-t)<18000)):null
 $('setupRisk').innerHTML=head('02 / Execution checks')+
 item('Bot enabled',s?s.paused?'Paused':'On':'No state',s?!s.paused:null)+
 item('Bot position',s?s.position?direction(s.position.d):'Flat':'No state',s?true:null)+
 item('Daily losses',s?fmt(lost)+' / 30 USDT':'No state',s?lost<30:null)+
 item('Loss streak',s?streak+' / 3':'No state',s?streak<3:null,'Limits reset at midnight UTC. Balance must stay positive.')+
 item('Balance > 0',s?fmt(s.balance):'No data',s?s.balance>0:null)+
 item('Price / mark',engine?fmt(s.quote.last)+' / '+fmt(s.quote.mark):failed?'Disconnected':s?.quote?'Stale':'No feed',engine,'Both must be less than 18 seconds old.')+
 (s?.position?item('Current stop',fmt(s.position.stop),true)+item(s.position.first?'Runner':'Target',fmt(s.position.first?s.position.runner:s.position.tp),true):item('50× stop & sizing',!risk?s?'Risk blocked':'No state':stop==null?'No bar':!fresh?'Stale price':'Stop '+fmt(stop),risk===false?false:ready?!!proposed:null,proposed?'At current quotes · Entry '+fmt(proposed.e)+' · 3R minimum target '+fmt(proposed.tp)+' · '+fmt(proposed.size)+' ZEC':ready?'Stop buffer or minimum size fails at current quotes.':'Waiting for a valid risk budget, candle and quote.'))
 const decision=s?.lastDecision===end&&s.log.find(r=>r.t>=end&&['Long opened','Short opened','Skipped'].includes(r.what))
 if(!closed&&!s?.position) $('setupRisk').innerHTML+=item('Entry available',s?.lastDecision>=end+B?'Already used':'Once per bar',s?s.lastDecision<end+B:null)
 const reasons=[]
 const chosen=probe?.a.d
 if(s?.position)reasons.push('Already tracking a '+direction(s.position.d)+' position.')
 if(s?.paused)reasons.push('Entries paused.')
 if(s?.lastDecision>=end+B)reasons.push('Entry used for this 15m candle.')
 if(!engine)reasons.push('Waiting for fresh bid, ask and mark. Automatic reconnection is active.')
 if(!probe)reasons.push('Syncing the current exchange candle and 20 prior candles.')
 else{
  if(probe.a.pace<1)reasons.push('Pace '+fmt(probe.a.pace,4)+'× needs to reach 1.0×.')
  if(!chosen)reasons.push('No clear side. Both trade pressure and candle direction are neutral.')
 }
 if(risk===false)reasons.push('Daily loss limit, loss streak or balance blocks entry.')
 if(s?.skipBar===end+B&&s.reason===s.skipReason)reasons.push('Last skip · '+s.reason)
 $('blockText').textContent=reasons.join('\n')||'Entry conditions met. Awaiting paper fill confirmation.'
 $('setupHeadline').textContent=closed?'Last close · reference only':s?.position?direction(s.position.d)+' open':s?.paused?'Bot paused':!engine?'Reconnecting feed':s?.lastDecision>=end+B?'Next candle pending':!probe?'Syncing volume':(chosen?direction(chosen):'Neutral')+' · '+fmt(probe.a.pace,3)+'× / 1.0×'
 $('setupTime').textContent=$('clock').textContent
 $('setupStatus').textContent=closed?'Live trading continues independently':reasons[0]||'Submitting paper entry'
 $('setupHint').textContent='Auto · both sides · 1.0× trigger'
}
setInterval(display,1000)
