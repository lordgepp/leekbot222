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
