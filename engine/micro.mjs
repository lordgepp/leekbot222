// OKX aggregate prints, contracts. No inference of individual intent or fills from depth.
const sum=a=>a.reduce((a,b)=>a+b,0),H=3600000
export function profile(rows){
 const bins=new Map()
 for(const b of rows)for(const [k,n] of b.bins)bins.set(k,(bins.get(k)||0)+n)
 if(!bins.size||bins.size>16000)return null
 const sorted=[...bins].sort((a,b)=>a[0]-b[0]),total=sum([...bins.values()])
 const max=Math.max(...bins.values())
 let i=sorted.findIndex(([,n])=>n===max),j=i,v=sorted[i][1],poc=sorted[i][0]
 while(v<.7*total&&(i||j<sorted.length-1)){
  if((sorted[i-1]?.[1]??-1)>=(sorted[j+1]?.[1]??-1))v+=sorted[--i][1]
  else v+=sorted[++j][1]
 }
 return {low:sorted[i][0]/4,high:(sorted[j][0]+1)/4,poc:(poc+.5)/4,total,bin:.25}
}
function anchor(rows,start,end){
 const bars=rows.filter(b=>+b[0]>=start&&+b[0]<end)
 if(!bars.length||bars.length*H!==end-start||bars.some((b,i)=>+b[0]!==start+i*H||!(+b[6]>0&&+b[7]>0)))return null
 const n=sum(bars.map(b=>+b[6])),v=sum(bars.map(b=>+b[7]))/n
 const sd=Math.sqrt(sum(bars.map(b=>b[6]*(b[7]/b[6]-v)**2))/n)
 return {start,end,v,sd,upper:v+2*sd,lower:v-2*sd,high:Math.max(...bars.map(b=>+b[2])),low:Math.min(...bars.map(b=>+b[3]))}
}
function context(series,f,t){
 const end=Math.floor(t/H)*H,day=Math.floor(end/(24*H))*24*H,week=day-(new Date(day).getUTCDay()+6)%7*24*H,session=Math.floor(end/(8*H))*8*H
 const hours=[...(series['1H']?.values()||[])].sort((a,b)=>a[0]-b[0])
 const anchors={daily:anchor(hours,day,end),weekly:anchor(hours,week,end),rolling24:anchor(hours,end-24*H,end)}
 const levels={}
 function add(label,p){if(p>0&&Number.isFinite(+p))levels[label]=+p}
 for(const [k,v] of Object.entries(anchors))if(v){add(k+' VWAP',v.v);if(v.sd>0){add(k+' +2σ',v.upper);add(k+' −2σ',v.lower)}}
 for(const [label,row] of [['Prior day',series['1Dutc']?.get(day-24*H)],['Prior week',series['1Wutc']?.get(week-168*H)]]){
  add(label+' high',row?.[2]);add(label+' low',row?.[3])
 }
 const prev=anchor(hours,session-8*H,session)
 add('Prior session high',prev?.high);add('Prior session low',prev?.low)
 for(const [k,m] of [['3m',3],['15m',15],['1H',60]]){
  const x=f[k]
  if(x?.bar.t===Math.floor(t/(m*60000))*m*60000-m*60000){add(k+' support',x.support);add(k+' resistance',x.resistance)}
 }
 const r=f['15m'],h=f['1H'],atr=levels['15m support']?r?.atr:null
 const bars=[...(series['15m']?.values()||[])].sort((a,b)=>a[0]-b[0]).slice(-20)
 const valid=atr>0&&bars.length===20&&bars.every((b,i)=>+b[0]===Math.floor(t/900000)*900000-(20-i)*900000)
 const ranges=bars.map(b=>b[2]-b[3]),baseline=sum(ranges.slice(0,15))
 const ratio=valid&&baseline?3*sum(ranges.slice(-5))/baseline:null
 const bias=levels['1H support']&&valid?(r.d===h.d?r.d:0):null
 return {levels,anchors,bias,atr:valid?atr:null,strength:valid?r.strength:null,slope:valid?r.slope:null,
 persistence:bias?bars.slice(-8).filter(b=>(b[4]-b[1])*bias>0).length/8:null,
 regime:bias==null?'Unknown':bias?'Trend':Math.abs(r.strength)<.3?'Range':'Transition',
 volatility:ratio==null?'Unknown':ratio>1.25?'Expansion':ratio<.75?'Compression':'Normal',ratio}
}
function windowOf(rows,t,s,atr){
 const current=rows.filter(b=>b.t>=t-s),prior=rows.filter(b=>b.t<t-s&&b.t>=t-2*s)
 const total=(a,k)=>sum(a.map(b=>b[k]))
 const buy=total(current,'buy'),sell=total(current,'sell'),volume=buy+sell,delta=buy-sell
 const base=total(prior,'sell')+total(prior,'buy'),prints=total(current,'n')
 const stats={buy,sell,delta,prints,seconds:s/1000,ready:false,label:'Unknown'}
 if(!atr||prints<8||total(prior,'n')<8||current.length<4||prior.length<4||!volume||!base||volume<.1*base||t-current.at(-1).last>5000||rows[0].t>t-2*s)return stats
 const move=current.at(-1).close-current[0].open,acceleration=volume/base
 const d=Math.sign(delta),effort=Math.abs(delta)/volume*Math.sqrt(Math.min(9,acceleration))
 const response=d*move/(atr*Math.sqrt(s/900000)),efficiency=response/Math.max(.2,effort)
 const label=acceleration<.7&&response>.4?'Possible exhaustion':effort<.2?'Mixed':
  response<-.2?'Failed aggression':response>.35&&efficiency>.5?'Initiative':acceleration>1.15&&response<.12?'Possible absorption':'Weak response'
 return {...stats,ready:true,label,d,move,acceleration,response,effort,efficiency,previousDelta:total(prior,'buy')-total(prior,'sell'),
 high:Math.max(...current.map(b=>b.high)),low:Math.min(...current.map(b=>b.low)),open:current[0].open,close:current.at(-1).close}
}
export class FlowTape{
 rows=new Map()
 changes=[]
 trade(x,now){
  const at=+x.ts,t=Math.floor(at/1000)*1000,p=+x.px,n=+x.sz
  if(!(p>0&&n>0&&Number.isFinite(p+n)&&at<=now+1000&&at>=now-5000))return
  this.start??=t
  let b=this.rows.get(t)
  if(!b){b={t,first:Infinity,last:0,low:p,high:p,n:0,buy:0,sell:0,bins:new Map()};this.rows.set(t,b)}
  if(at<b.first){b.first=at;b.open=p}
  if(at>=b.last){b.last=at;b.close=p}
  b.low=Math.min(b.low,p);b.high=Math.max(b.high,p);b.n++;b[x.side]+=n
  const k=Math.floor(p*4)
  if(b.bins.size>=256&&!b.bins.has(k))b.overflow=true
  else b.bins.set(k,(b.bins.get(k)||0)+n)
  if(this.rows.size>905)this.rows.delete(Math.min(...this.rows.keys()))
 }
 book(b){
  const prev=this.depth
  if(prev&&b.ts<=prev.ts)return
  this.depth=b
  if(!prev||b.ts-prev.ts>2000){this.changes=[];return}
  const change={ts:b.ts,add:0,remove:0,matched:0}
  for(const side of ['asks','bids'])for(const [p,n] of b[side]){
   const old=prev[side].find(z=>+z[0]===+p)
   if(old){change.matched++;change.add+=Math.max(0,n-old[1]);change.remove+=Math.max(0,old[1]-n)}
  }
  this.changes.push(change);if(this.changes.length>200)this.changes.shift()
 }
 read(feed,now){
  const t=Math.floor(now/1000)*1000
  if(this.last?.at===t)return this.last
  const rows=[...this.rows.values()].filter(b=>b.t<t&&b.t>=t-900000).sort((a,b)=>a.t-b.t)
  const c=context(feed.series,feed.closedFrames,t),book=this.depth,oi=feed.oi,old=feed.prevOI
  const fast=windowOf(rows,t,15000,c.atr),slow=windowOf(rows,t,60000,c.atr)
  const elapsed=rows.length?Math.min(900000,t-(this.start??rows[0].t)):0,cvd=rows.length?sum(rows.map(b=>b.buy-b.sell)):null
  const area=rows.length>=20&&!rows.some(b=>b.overflow)&&t-rows.at(-1).last<5000?profile(rows):null
  const changes=this.changes.filter(b=>b.ts>=now-15000&&b.matched)
  let depth=null
  if(book&&Math.abs(now-book.ts)<3000){
   const bid=sum(book.bids.map(b=>+b[1])),ask=sum(book.asks.map(b=>+b[1]))
   if(bid+ask>0)depth={bid,ask,imbalance:(bid-ask)/(bid+ask),add:changes.length?sum(changes.map(b=>b.add)):null,remove:changes.length?sum(changes.map(b=>b.remove)):null}
  }
  return this.last={...c,at:t,fast,slow,area,elapsed,cvd,depth,
   source:{trades:rows.at(-1)?.last,books5:book?.ts,oi:oi?.ts,previousOI:old?.ts,funding:feed.rateAt,quote:feed.prices.ts,mark:feed.prices.mt},
   funding:Math.abs(now-feed.rateAt)<125000?feed.rate:null,oiChange:old&&oi&&Math.abs(now-oi.ts)<90000&&oi.ts>old.ts&&oi.ts-old.ts<125000?oi.contracts-old.contracts:null}
 }
}
