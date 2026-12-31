import {candles,feature} from '../worker/index.js'
export const variants={G:'Matched control',H:'Reversal cooldown',I:'Sustained pressure',J:'Wick rejection',K:'Exhaustion',L:'Trade memory',M:'All five'}
export const trialIds=Object.keys(variants)
// Local cumulative tape counters may reset on candle roll or restart.
// Only use increments actually observed during this uninterrupted session.
export function pressure(state,tape,t){
 const rows=state.flow??=[],prev=rows.at(-1)
 if(!tape||!Number.isFinite(tape.tradeTime)||t-tape.tradeTime>5000||tape.tradeTime>t+1000){
  rows.length=0;return []
 }
 const {buy,sell}=tape
 if(prev&&(prev.bar!==tape.t||t-prev.t>5000||buy<prev.buy||sell<prev.sell))rows.length=0
 if(!rows.length||t-rows.at(-1).t>=500)rows.push({t,buy,sell,bar:tape.t})
 while(rows.length&&rows[0].t<t-50000)rows.shift()
 const edges=[45,30,15].map(sec=>rows.findLast(r=>r.t<=t-sec*1000))
 if(!edges.every(Boolean))return []
 edges.push({buy,sell})
 return edges.slice(1).map((r,i)=>r.buy-edges[i].buy-r.sell+edges[i].sell)
}
export function facts(packet,a,flow){
 let atr=null
 try{atr=feature(candles(packet.sets[3],900000,a.end-900000,20)).atr}catch{}
 const {h,l,c,o}=packet.live
 const wick=h>l?(a.d>0?h-Math.max(o,c):Math.min(o,c)-l)/(h-l):null
 return {flow,wick,extension:atr>0?a.d*(c-o)/atr:null}
}
// Learn the wait from completed, clean primary entries in the same context.
// Control outcomes remain observable even when the memory arm abstains.
export function recall(previous,d,primary,t){
 if(!previous||previous.exit>t||t-previous.exit>=300000)return null
 const reverse=d!==previous.d
 if(!reverse&&previous.net>=0)return null
 const stop=previous.why==='Stop',loss=previous.net<0
 const examples=[]
 for(let i=primary.length-1;i>0&&examples.length<20;i--){
  const r=primary[i],p=primary[i-1]
  if(r.exit>=t||p.exit>r.opened||r.opened-p.exit>=300000||[r,p].some(v=>v.gap||v.fundingUnknown))continue
  if((r.d!==p.d)===reverse&&(p.why==='Stop')===stop&&(p.net<0)===loss)examples.push(r)
 }
 const mean=examples.length?examples.reduce((s,x)=>s+x.net,0)/examples.length:null
 const base=stop?3:loss?2:1
 const minutes=examples.length<5?base:mean<0?5:mean>0?1:base
 return {previousId:previous.id,previousNet:previous.net,previousExit:previous.exit,previousReason:previous.why,reverse,minutes,count:examples.length,mean,until:previous.exit+minutes*60000}
}
export function filter(k,a,info,last,primary,t){
 const use=id=>k===id||k==='M',reasons=[]
 const memory=use('L')?recall(last,a.d,primary,t):null
 if(use('H')&&last&&last.d!==a.d&&t-last.exit<180000)reasons.push('Opposite side within 3 min')
 if(use('I')&&(info.flow.length!==3||!info.flow.every(v=>v*a.d>0)))reasons.push('Need 3 aligned 15s volume windows')
 if(use('J')&&(info.wick==null||info.wick>=.4))reasons.push('Rejection wick ≥40% or no range')
 if(use('K')&&(info.extension==null||info.extension>=1.5))reasons.push('Move ≥1.5 ATR or no baseline')
 if(memory&&t<memory.until)reasons.push('Memory · '+memory.minutes+' min after '+memory.previousReason+' · '+(memory.reverse?'flip':'retry'))
 return {reason:reasons.join(' / '),memory,previousId:last?.id??null,...info}
}

// Independent paper accounts that start together. N mirrors primary with fresh capital.
export const entryTests={N:'Matched baseline',O:'Pullback',Q:'Sweep + reclaim',R:'Failed zone',S:'Trend hold',T:'Tier isolation',U:'Old liquidation'}
export const entryIds=Object.keys(entryTests)
export function entryFilter(k,a,packet,t,rows){
 const d=a.d,price=d>0?packet.quote.ask:packet.quote.bid
 const info={price,reason:''}
 if(!['O','Q','R'].includes(k))return info
 let closed
 try{closed=candles(packet.sets[5],180000,Math.floor(t/180000)*180000,60)}
 catch{return {...info,reason:'Pending 3m history'}}
 const bar=closed.at(-1),prior=closed.slice(-11,-1),f=feature(closed.slice(0,-1))
 const top=Math.max(...prior.map(x=>x.h)),bottom=Math.min(...prior.map(x=>x.l))
 const edge=d>0?bar.l:bar.h
 if(k==='O'){
  // Touch the prior fast average, close back on trend and avoid chasing a late move.
  info.ema=f.fast;info.atr=f.atr
  if((edge-f.fast)*d>0||(bar.c-f.fast)*d<=0||(price-f.fast)*d<0||(price-f.fast)*d>f.atr*.5)info.reason='Need EMA8 pullback and reclaim within 0.5 ATR'
 }
 if(k==='Q'){
  info.level=d>0?bottom:top
  if((edge-info.level)*d>=0||(bar.c-info.level)*d<=0||(price-info.level)*d<=0)info.reason='Need 3m sweep and reclaim of previous 10 bars'
 }
 if(k==='R'){
  const hit=rows.findLast(r=>r.exit<=t&&t-r.exit<=7200000&&r.net<0&&r.d===d&&Math.abs(price/r.e-1)<=.003)
  if(hit){
   info.previousId=hit.id;info.level=d>0?top:bottom
   if(bar.t<hit.exit||(bar.c-info.level)*d<=0||(price-info.level)*d<=0)info.reason='Lost within 0.3% in last 2h · need fresh 10-bar break'
  }
 }
 return info
}

// Stop budgets are multiples of initial margin, independent from entry sizing.
export const stopTests={V:'Flexible',W:'Extended',X:'Wide',Y:'Adaptive ATR'}
export const stopIds=['N',...Object.keys(stopTests)]

// Separate trend from three-bar momentum. Keep legacy readings for the AH control.
export const trendTests={Z:'EMA only',AA:'EMA + VWAP',AB:'4 of 5',AC:'3 of 5',AD:'Hourly pullback',AE:'Strict + 0.8×',AF:'Adaptive volume',AG:'Adaptive pullback',AH:'Prior trend'}
export const trendIds=['N',...Object.keys(trendTests)]
export function trendFeature(bars){
 const f=feature(bars),close=bars.at(-1).c
 const ema=Math.sign(f.fast-f.slow)
 const distance=f.vw>0?(close-f.vw)/f.vw:null
 const strict=distance!==null&&ema*distance>0?ema:0
 const d=distance!==null&&ema*distance>=-0.0015?ema:0
 const volumes=bars.slice(-20).map(b=>b.v).sort((a,b)=>a-b)
 const mean=volumes.reduce((x,y)=>x+y,0)/20
 const adaptive=mean>0?Math.max(.8,Math.min(1.2,(volumes[9]+volumes[10])/(2*mean))):null
 return {...f,legacy:f.d,ema,strict,d,close,distance,adaptive,momentum:close/bars.at(-4).c-1}
}
export function trendRule(k,trends,side){
 const key=k==='Z'?'ema':k==='AA'||k==='AE'?'strict':k==='AH'?'legacy':'d'
 const frames=k==='AD'?[trends[4]]:trends
 const needed=k==='AB'?4:k==='AC'?3:frames.length
 const missing=trends.some(z=>z.d==null)
 const bad=frames.filter(z=>z[key]!==side)
 const count=frames.length-bad.length
 const threshold=k==='AF'?trends[2].adaptive:k==='A'||k==='AE' ? .8:k==='C'?1.2:1
 const reason=missing?'Pending closed candles · '+trends.filter(z=>z.d==null).map(z=>z.minutes+'m').join(', '):
  threshold==null?'Missing volume baseline':count>=needed?'':'Need '+needed+' of '+frames.length+' · '+bad.map(z=>z.minutes+'m '+(z[key]>0?'up':z[key]<0?'down':'mixed')).join(', ')
 return {key,count,needed,threshold,reason}
}

// Primary G is distinct from the legacy research account with ID G.
export function pullbackSignal(base,m,t){
 if(!base)return null
 const f=m?.fast
 const ready=f?.ready&&t>=m.at&&t-m.at<3000&&[f.move,f.delta,f.buy,f.sell].every(Number.isFinite)
 const delta=ready?f.delta:null
 return {...base,setup:'G · Trend pullback',delta,d:Math.sign(delta||0),
  recovery:ready?{at:m.at,move:f.move,buy:f.buy,sell:f.sell}:null}
}
export function pullbackRule(trends,a){
 const d=a?.d,high=trends.slice(3),count=high.filter(z=>d&&z.d===d).length
 const pullbacks=trends.slice(0,2).filter(z=>z.body*d<0||z.d*d<0).map(z=>z.minutes)
 const reason=!a?.recovery?'Waiting for fresh 15s trades':!d?'Balanced 15s pressure':
  high.some(z=>z.d==null)?'Waiting for closed 30m and 1h candles':
  count!==2?'Need 30m and 1h trends with 15s pressure':
  !pullbacks.length?'Waiting for a 3m or 5m pullback':
  !(a.recovery.move*d>0)?'Waiting for price to follow 15s pressure':''
 return {key:'G-pullback',threshold:1,needed:2,count,pullbacks,reason}
}
