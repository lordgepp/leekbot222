import {plan} from '../worker/index.js'
export const arms={ML:'Location screen',ME:'Rewarded flow',MR:'Absorption rotation',MC:'Trend initiative',MF:'Failed break',MP:'Trend retrace',MS:'Sweep reclaim',MT:'Expiry + chase',MI:'Structural invalidation',MD:'Thesis management',MG:'Structural target',MX:'Combined structure',MJ:'Combined · isolated'}
const independent=['MR','MC','MF','MP','MS','MX','MJ']
export const ttl={MC:20,MR:24,MF:18,MP:30,MS:12,MT:15,MX:18,MJ:18}
const init=w=>w?.ready&&w.label==='Initiative'?w.d:0
const failed=w=>w?.ready&&['Possible absorption','Failed aggression'].includes(w.label)?w.d:0
export function locate(m,p){
 if(!m?.atr||!(p>0))return null
 const {fast:f,slow:s,area,atr}=m
 const established=area&&m.elapsed>=900000
 const lv={...m.levels}
 if(established)Object.assign(lv,{VAH:area.high,VAL:area.low,POC:area.poc})
 const levels=Object.entries(lv).map(([name,v])=>({name,v,z:(p-v)/atr})).sort((a,b)=>Math.abs(a.z)-Math.abs(b.z))
 const near=levels[0]
 if(!near)return null
 const location=!established?'Value forming':Math.min(Math.abs(p-area.low),Math.abs(p-area.high))<=.2*atr?'Value edge':p>area.high||p<area.low?'Outside value':'Inside value'
 const rejection=f.ready&&levels.find(l=>Math.abs(l.z)<.5&&((l.z>0&&f.low<l.v-.05*atr&&f.close>l.v)||(l.z<0&&f.high>l.v+.05*atr&&f.close<l.v)))
 const accepted=s.ready&&(s.low>near.v||s.high<near.v)
 const flow=init(f),sustained=flow&&flow===init(s)?flow:0
 const trap=failed(f)||failed(s)
 const sweep=rejection?Math.sign(rejection.z):0
 const inside=established&&p>=area.low&&p<=area.high
 const breakout=inside&&s.ready&&((s.high>area.high+.1*atr&&p<area.high&&trap===1)?-1:(s.low<area.low-.1*atr&&p>area.low&&trap===-1)?1:0)
 const reversal=established&&trap&&Math.abs(p-(trap>0?area.high:area.low))<=.3*atr&&f.ready&&trap*f.move<=0?-trap:0
 const pull=m.bias&&flow===m.bias&&s.ready&&s.previousDelta*flow<0&&s.delta*flow>s.previousDelta*flow&&Math.abs(near.z)<.5?flow:0
 const continuation=m.bias&&sustained===m.bias&&m.slope*m.bias>0&&m.persistence>=.5&&Math.abs(near.z)<.65?sustained:0
 return {levels,near,location,rejection:rejection||null,behavior:rejection?'Rejection at '+rejection.name:accepted?'60s held beyond '+near.name:'Testing '+near.name,
  signals:{MR:reversal,MC:continuation,MF:breakout||0,MP:pull,MS:sweep===flow?sweep:0},sustained,trap}
}
const waits={MR:'Need failed pressure at a value edge',MC:'Need persistent trend and rewarded flow near structure',MF:'Need failed pressure and return inside value',MP:'Need renewed initiative after counterpressure',MS:'Need a sweep, reclaim and confirming initiative'}
export function choose(k,a,m,l,rule,book,q,t,config=ttl){
 const separate=independent.includes(k),combo=k==='MJ'||k==='MX'
 const type=combo?['MF','MS','MP','MR','MC'].find(i=>l?.signals[i]):k
 const d=separate?l?.signals[type]:a.d
 const threshold=type==='MC'||!separate?1:0
 const why=!l?'Waiting for reliable structure':separate&&(!m.fast.ready||!m.slow.ready)?'Waiting for both flow windows':!d?waits[type]||'Waiting for directional setup':a.pace<threshold?'Below 1× pace':!separate&&rule.reason?rule.reason:
 k==='ML'&&Math.abs(l.near.z)>.35?'Away from structural zone':k==='ME'&&l.sustained!==d?'Pressure not rewarded across both windows':null
 if(why){delete book[k];return {why,threshold,ttl:config[k]}}
 const timed=!!config[k]
 let b=book[k]
 if(!b||b.d!==d||b.type!==type)b=book[k]={d,type,at:t,origin:d>0?q.ask:q.bid}
 const age=t-b.at,chase=( (d>0?q.ask:q.bid)-b.origin)*d/m.atr
 const reason=timed&&(b.used||age>=config[k]*1000||age<0)?'Signal spent or expired · wait for reset':
 timed&&chase>.3?'Late · over 0.30 ATR from trigger':
 timed&&(Math.abs(t-q.ts)>3000||Math.abs(t-q.mt)>3000||q.ask-q.bid>.1*m.atr)?'Spread or latency too high':null
 return {d,type,threshold,age,chase,why:reason,ttl:config[k],timed}
}
export function thesis(signal,s,q,t,m,l,pick){
 const d=signal.d,e=(d>0?q.ask:q.bid)*(1+d*.0004)
 const next=plan({...signal,stop:e*(1-d*.004)},q,Infinity,{...s.limits,balance:s.balance})
 if(!next)return null
 const type=pick?.type||signal.arm,rotation=['MR','MF','MS'].includes(type),atr=m?.atr
 const levels=l?.levels||[],area=m?.area
 let zone=type==='MS'?l?.rejection:['MR','MF'].includes(type)&&area?{name:d>0?'VAL':'VAH',v:d>0?area.low:area.high}:levels.find(v=>v.z*d>=0)
 zone??=l?.near
 const invalid=zone&&atr?zone.v-d*.25*atr:null
 const boundary=next.liq!=null&&d*(next.liq-next.stop)>0?next.liq:next.stop
 const fits=invalid!=null&&(invalid-boundary)*d>0&&(e-invalid)*d>0
 const costs=(q.ask-q.bid)+e*.0018
 const candidates=levels.filter(x=>d*(x.v-e)>costs+.1*atr)
 const target=(rotation?candidates.find(x=>/POC|VWAP/.test(x.name)):null)||candidates[0]||(atr?{name:'2 ATR extension',v:e+2*d*atr}:null)
 const viable=!!target&&(target.v-e)*d>costs
 const support=[],conflict=[],missing=[]
 for(const [name,v] of [['HTF',m?.bias],['15s initiative',init(m?.fast)],['60s initiative',init(m?.slow)],['Failed pressure',-l?.trap]]){
  if(v)(d===v?support:conflict).push(name)
 }
 if(!m?.fast.ready||!m?.slow.ready)missing.push('Flow windows')
 if(!l||l.location==='Value forming')missing.push('Full profile')
 if(!m?.depth)missing.push('Depth')
 if(!m?.anchors.weekly)missing.push('Weekly VWAP')
 const f=m?.fast,w=m?.slow,v=m?.anchors.daily?.v
 const vector=[d,m?.bias,atr&&v?(e-v)/atr:null,f?.efficiency,w?.efficiency,failed(f),f?.response,atr&&invalid?(e-invalid)*d/atr:null,pick?.chase,zone&&atr?(e-zone.v)/atr:null,m?.ratio,m?.persistence].map(x=>Number.isFinite(x)?Math.tanh(x):null)
 return {at:t,d,type,setup:arms[type]||signal.setup,regime:m?.regime||'Unknown',volatility:m?.volatility,location:l?.location,behavior:l?.behavior,
  expectation:rotation?'Rotate toward value':'Extend in signal direction',advantage:rotation?'Failed pressure or reclaimed level':l?.sustained===d?'Rewarded initiative':'Directional hypothesis',
  zone,invalid,fits,boundary,target,viable,cost:costs*next.size,support,conflict,missing,evidence:missing.length?'Partial':support.length>conflict.length?'Supportive':'Mixed',
  flow:[f?.label,w?.label],rotation,age:pick?.age,ttl:pick?.ttl,atr,schema:'structure-1',vector}
}
export function manage(p,m,l,q,t){
 const x=p?.thesis
 if(!x)return
 const d=p.d,price=d>0?q.bid:q.ask,prev=p.monitor
 const fresh=l&&m.fast.ready&&m.slow.ready&&t-m.at<3000&&Math.abs(q.ts-t)<3000&&Math.abs(q.mt-t)<3000
 const breached=x.invalid!=null&&d*(price-x.invalid)<0
 const opposite=l?.sustained===-d,fade=fresh&&(failed(m.fast)===d||m.fast.label==='Possible exhaustion')
 const retrace=x.atr&&p.mfe*p.e>.75*x.atr&&p.mfe*p.e-(price-p.e)*d>.6*x.atr
 const adverse=fresh&&(opposite||breached||fade&&retrace)
 const since=adverse?(prev?.since&&t-prev.at<3000?prev.since:t):null
 const invalid=since!=null&&t-since>=20000&&(opposite||breached&&init(m.fast)===-d||fade&&retrace)
 const reached=x.viable&&(price-x.target.v)*d>=0
 const status=!fresh?'Uncertain':invalid?'Invalidated':reached?'Completed':adverse||fade||retrace?'Weakening':l.sustained===d?'Strengthening':'Stable'
 p.monitor={at:t,since,status,reason:!fresh?'Missing observations':opposite?'Opposite initiative':breached?'Lost structure':fade?'Initiative fading':retrace?'Progress retraced':l.behavior,
 volatility:m?.volatility,firstInvalid:prev?.firstInvalid??(invalid?t:null),completed:prev?.completed||!!reached,weak:prev?.weak||status==='Weakening'}
 if(!['MI','MD','MG','MX','MJ'].includes(p.account))return
 p.structuralExit=null
 if(!fresh)return
 if(p.account!=='MG'&&invalid)p.structuralExit='Structure lost'
 else if(['MG','MD','MX','MJ'].includes(p.account)&&reached&&!p.first)p.structuralExit='Target'
 else if(p.account==='MD'&&since&&t-since>=12000&&(p.first||Math.abs(price-p.e)<.12*x.atr))p.structuralExit=p.first?'Protect runner':'Scratch'
}
export function diagnose(r){
 const x=r.thesis,y=r.monitor
 if(!x||r.gap||r.fundingUnknown||!y||y.status==='Uncertain')return 'Insufficient evidence'
 if(y.firstInvalid&&r.exit-y.firstInvalid>30000)return 'Delayed invalidation'
 if(y.completed&&r.net<0)return 'Thesis reached · poor execution'
 if(x.age>15000&&x.vector[8]>.2)return 'Late entry'
 if(x.rotation&&y.firstInvalid)return 'Failed absorption'
 if(y.firstInvalid&&x.behavior?.startsWith('60s held'))return 'Possible false breakout'
 if(y.firstInvalid)return 'Incorrect thesis'
 if(!x.fits)return 'Poor location'
 if(y.weak&&r.mfe>.005)return 'Possible momentum exhaustion'
 if(!x.support.length)return 'Premature entry candidate'
 return r.net<0?'Valid setup · unfavorable outcome':'No observed violation'
}
// Use only earlier completed episodes in the same mode, strategy and setup family.
// Outcomes and subsequent deterioration never enter the query vector.
export function similar(rows,x,mode){
 const hits=[]
 for(const r of rows.slice(-1500)){
  const y=r.thesis
  if(!y||y.schema!==x.schema||r.exit>=x.at||r.mode!==mode||r.gap||r.fundingUnknown||y.type!==x.type||y.d!==x.d)continue
  const diffs=x.vector.flatMap((v,i)=>v==null||y.vector[i]==null?[]:[v-y.vector[i]])
  if(diffs.length<7)continue
  const distance=Math.hypot(...diffs)/Math.sqrt(diffs.length)+.2*(x.regime!==y.regime)+.2*(x.location!==y.location)
  if(distance<=.5)hits.push({id:r.id,distance,net:r.net,weak:!!r.monitor?.weak})
 }
 const top=hits.sort((a,b)=>a.distance-b.distance).slice(0,20)
 return {n:top.length,mean:top.length?top.reduce((a,b)=>a+b.net,0)/top.length:null,weak:top.filter(r=>r.weak).length,nearest:top[0]?.id}
}
