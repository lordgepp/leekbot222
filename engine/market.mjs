const symbol='ZEC-USDT-SWAP',frames=['1Dutc','1H','30m','15m','5m','3m'],B=900000
export const bars=['1m','5m','15m','30m','1H','2H','4H','12Hutc','1Dutc','1Wutc','1Mutc','3m']
const allowed=['market/candles','market/history-candles','market/ticker','market/books','public/mark-price','public/funding-rate','public/funding-rate-history']
async function read(path,args={}){
 if(!allowed.includes(path))throw Error('Public feed only')
 const url='https://www.okx.com/api/v5/'+path+'?'+new URLSearchParams({instId:symbol,...args})
 const r=await fetch(url,{signal:AbortSignal.timeout(7500),redirect:'error'})
 if(!r.ok)throw Error(path+' HTTP '+r.status)
 const x=await r.json()
 if(x.code!=='0'||!x.data?.length||!x.data.every(v=>Array.isArray(v)||v.instId===symbol||(path==='market/books'&&!v.instId&&v.asks&&v.bids)))throw Error('Missing '+path)
 return x.data
}
export class Feed{
 constructor(onTick){
  this.tick=onTick;this.prices={};this.series={};this.pending=new Map();this.busy=new Set()
  this.sockets={};this.ids=new Set();this.timers=[];this.errors={};this.cursors={}
 }
 async task(key,fn){
  if(this.busy.has(key))return
  this.busy.add(key)
  try{await fn();delete this.errors[key]}catch(e){this.errors[key]=e.message.slice(0,80)}finally{this.busy.delete(key)}
 }
 ingest(ch,rows,now=Date.now()){
  for(const x of rows){
   const q=this.prices
   if(ch==='tickers'&&+x.ts>=(q.ts||0))Object.assign(q,{last:+x.last,bid:+x.bidPx,ask:+x.askPx,ts:+x.ts})
   if(ch==='mark-price'&&+x.ts>=(q.mt||0))Object.assign(q,{mark:+x.markPx,mt:+x.ts})
   if(ch==='books5'&&+x.ts>=(this.depth?.ts||0))this.depth={ts:+x.ts,asks:x.asks.slice(0,5).map(v=>v.slice(0,2)),bids:x.bids.slice(0,5).map(v=>v.slice(0,2))}
   if(ch==='trades'){
    const t=Math.floor(+x.ts/B)*B
    if(!x.tradeId||this.ids.has(x.tradeId)||!['buy','sell'].includes(x.side)||!(+x.sz>0)||t!==Math.floor(now/B)*B)continue
    if(this.tape?.t!==t){this.ids.clear();this.tape={t,buy:0,sell:0,full:!!this.connected&&this.connected<=t}}
    this.ids.add(x.tradeId);this.tape[x.side]+=+x.sz;this.tape.tradeTime=Math.max(this.tape.tradeTime||0,+x.ts)
   }
   if(ch.startsWith('candle')){
    const bar=ch.slice(6),t=+x[0],values=x.slice(0,6).map(Number)
    if(!bars.includes(bar)||!values.every(Number.isFinite)||values[3]<=0||values[2]<Math.max(values[4],values[1])||values[3]>Math.min(values[1],values[4])||values[5]<0)continue
    if(x[8]==='1'){
     const key=bar+'.'+t
     if(!this.pending.has(key))this.pending.set(key,[bar,values])
     const a=this.series[bar]??=new Map()
     a.set(t,x)
     if(a.size>110)a.delete(Math.min(...a.keys()))
    }else if(bar==='15m'&&t===Math.floor(now/B)*B&&(!this.live||this.live.t<t||this.live.t===t&&+x[5]>=this.live.v&&now>=this.live.seen)){
     this.live={t,o:+x[1],h:+x[2],l:+x[3],c:+x[4],v:+x[5],seen:now}
    }
   }
  }
 }
 packet(now=Date.now()){
  const sets=frames.map(k=>Array.from(this.series[k]?.values()||[]).sort((a,b)=>+b[0]-a[0]).slice(0,70))
  return {sets,quote:{...this.prices},live:this.live,tape:this.tape,depth:now-this.depth?.ts<15000?this.depth:null,rate:this.rate,nextFunding:this.nextFunding,settlements:this.settlements}
 }
 socket(group){
  if(this.stopped)return
  const w=new WebSocket('wss://ws.okx.com/ws/v5/'+group)
  this.sockets[group]=w
  let received=Date.now(),ended=false
  const reset=()=>{
   if(ended)return
   ended=true;clearInterval(clock)
   if(group==='public'){this.connected=0;if(this.tape)this.tape.full=false}
   try{w.close()}catch{}
   if(!this.stopped)setTimeout(()=>this.socket(group),1600)
  }
  const clock=setInterval(()=>{
   if(Date.now()-received>15000)return reset()
   if(Date.now()-received>5500&&w.readyState===1)w.send('ping')
  },3000)
  w.onclose=w.onerror=reset
  w.onopen=()=>{
   if(group==='public')this.connected=Date.now()
   const channels=group==='public'?['tickers','trades','books5','mark-price']:bars.map(b=>'candle'+b)
   w.send(JSON.stringify({op:'subscribe',args:channels.map(channel=>({channel,instId:symbol}))}))
  }
  w.onmessage=e=>{
   if(ended)return
   received=Date.now()
   if(e.data==='pong')return
   try{
    const msg=JSON.parse(e.data)
    if(msg.event==='error'){this.errors[group]=String(msg.code);return}
    if(!msg.data||msg.arg.instId!==symbol)return
    this.ingest(msg.arg.channel,msg.data)
    if(msg.arg.channel!=='books5')this.tick()
   }catch{this.errors[group]='Malformed packet'}
  }
 }
 recover(){
  const now=Date.now()
  const retrieve=(channel,path,args)=>this.task(channel,async()=>{this.ingest(channel,await read(path,args),now);this.tick()})
  if(!(now-this.prices.ts<4500))retrieve('tickers','market/ticker')
  if(!(now-this.prices.mt<4500))retrieve('mark-price','public/mark-price',{instType:'SWAP'})
  if(!(now-this.depth?.ts<10000))retrieve('books5','market/books',{sz:5})
  const latest=this.series['15m']
  if(!(now-this.live?.seen<5000)||!latest?.has(Math.floor(now/B)*B-B)||latest.size<60)retrieve('candle15m','market/candles',{bar:'15m',limit:75})
 }
 refresh(){
  for(const bar of bars)this.task('recent'+bar,async()=>{
   const now=Date.now()
   this.ingest('candle'+bar,await read('market/candles',{bar,limit:this.series[bar]?.size>=65?5:80}),now)
  })
  this.task('rates',async()=>{
   const [x]=await read('public/funding-rate')
   this.rate=+x.fundingRate;this.nextFunding=+x.fundingTime
  })
  this.task('settled',async()=>{
   const rows=await read('public/funding-rate-history',{limit:40})
   this.settlements=rows.map(x=>({rate:Number(x.realizedRate||x.fundingRate),at:+x.fundingTime})).filter(r=>Number.isFinite(r.rate)&&r.at>0).sort((a,b)=>a.at-b.at)
  })
 }
 backfill(){
  const k=bars.find(b=>this.cursors[b]!==0)
  if(!k)return
  this.task('backfill',async()=>{
   const end=this.cursors[k]||Math.min(...(this.series[k]?.keys()||[]))
   if(!Number.isFinite(end))return
   const rows=await read('market/history-candles',{bar:k,after:end,limit:100})
   this.ingest('candle'+k,rows)
   this.cursors[k]=rows.length<100?0:Math.min(...rows.map(x=>+x[0]))
  })
 }
 start(){
  this.socket('public');this.socket('business')
  this.refresh();this.recover()
  this.timers=[setInterval(()=>this.recover(),2200),setInterval(()=>this.refresh(),60000),setInterval(()=>this.backfill(),6000)]
 }
 stop(){this.stopped=true;this.timers.forEach(clearInterval);Object.values(this.sockets).forEach(w=>w.close())}
}
