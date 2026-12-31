// Read-only forward tests on copies of Strategy G fills. Percentages use initial margin.
export const runners=['R1 · 100 pp','R2 · 150 pp','R3 · 200 pp','R4 · Adaptive ATR','R5 · Swing','R6 · HOLD floors','R7 · Half + adaptive','R8 · Combined']
export function hold(packet,trends,d,t){
 const m=packet.micro,q=packet.quote
 const check=(n)=>{const z=trends?.find(x=>x.minutes===n)
  return z?.d==null||z.end!==Math.floor(t/(60000*n))*60000*n?null:z.d===d}
 const frame=packet.frames?.['15m'],bar=frame?.bar
 const swing=bar?.t===Math.floor(t/900000)*900000-900000?frame.swing32:null
 const level=m?.levels?.[d>0?'15m support':'15m resistance']
 const v=m?.anchors?.daily?.v
 const f=m?.fast,s=m?.slow
 const ready=f?.ready&&s?.ready&&t>=m.at&&t-m.at<3000&&[f,s].every(w=>[w.move,w.delta,w.acceleration].every(Number.isFinite))
 const opposite=w=>w.delta*d<0&&w.move*d<0
 const conflict=ready&&opposite(f)&&opposite(s)
 const tests=[
  ['1h trend',check(60)],['30m trend',check(30)],
  [d>0?'Support holds':'Resistance holds',level>0?d*(q.last-level)>0:null],
  ['Volume easing',ready?s.acceleration<1:null],
  ['Opposing flow contained',ready?!conflict:null],
  ['15m structure',swing?swing===(d>0?'Higher':'Lower'):null],
  ['Daily VWAP',v>0?d*(q.last-v)>0:null],['5m context',check(5)]]
 const [hour,half,intact,easing,,structure]=tests.map(x=>x[1])
 const adverse=ready&&s.move*d<0
 const reversal=conflict&&!easing&&(intact===false||hour===false&&half===false)
 const healthy=adverse&&hour&&half&&intact&&easing&&!conflict
 const classification=!ready?'Collecting flow':reversal?'Possible reversal':healthy?'Possible profit-taking':
  conflict?'Opposing pressure':adverse?'Unconfirmed pullback':hour&&half&&intact?'Trend intact':'Mixed evidence'
 return {t,d,tests,classification,ready,reversal,healthy:!!healthy,
  swing:swing?(d>0?bar.l:bar.h):null,structure}
}
export function protect(r,k,t,net,m,h,close){
 const {d,left,margin,peak}=r
 const idx=k-6,atr=m?.atr
 const old=r.floor
 if(idx<=3)r.floor=Math.max(old,peak-margin*[0,1,1.5,2][idx])
 if(idx>=6){
  const milestones=Math.floor(peak/margin+1e-9)
  const bank=(milestones-1.5)*margin
  r.floor=Math.max(old,bank)
  if(h?.reversal){
   if(!r.lastEvidence||t-r.lastEvidence>3000)r.since=t
   r.lastEvidence=t
   if(t-r.since>=15000)return close(r,t,net,'Sustained reversal')
  }else r.lastEvidence=r.since=null
 }
 if(atr>0){
  const multiple=h?.healthy?3:h?.reversal?1:m.volatility==='Expansion'?2.5:2
  const volatility=peak-multiple*atr*left
  const level=h?.swing
  const px=(level-d*.25*atr)*(1-d*.0004)
  const structural=level>0?r.cash+left*(d*(px-r.e)-.0005*px):null
  if(idx===4)r.floor=Math.max(old,volatility)
  if(idx===5&&structural!=null)r.floor=Math.max(old,structural)
  if(idx>=7){
   // Require a break of both bands on a normal pullback. Tighten on reversal evidence.
   const band=structural==null?volatility:(h.reversal?Math.max:Math.min)(structural,volatility)
   r.floor=Math.max(r.floor,band)
  }
 }
 if(net<=r.floor)close(r,t,net,'Trailing threshold')
}
