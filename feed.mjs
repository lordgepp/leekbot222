// Use the same OKX collector for the standalone worker and the browser.
import fs from 'node:fs'
export function collector(){
 const html=fs.readFileSync('page.html','utf8')
 const section=(from,to)=>html.slice(html.indexOf(from),html.indexOf(to,html.indexOf(from)))
 return section('const interval=900000','async function call(')+section('function socket(group','let side=1,submitting')+section('function candle(x)','function chartSocket(')
}
export function runFeed(liveSignal,onPacket){
 const init=new Function('liveSignal','onPacket',`
 let stream,state,pending=false,ws,forming
 const window={}
 ${collector()}
 window.currentProbe=()=>{
  const now=Date.now(),packet=fastPacket(now)
  try{if(liveSignal(packet,now))return {packet}}catch{}
 }
 let sent=0
 async function sample(){
  if(pending)return
  pending=true;sent=Date.now()
  try{state=await onPacket(await packet())}catch(e){console.error(e.message)}finally{pending=false}
 }
 window.checkEntry=()=>{if(Date.now()-sent>=800&&window.currentProbe())sample()}
 socket('public','tickers');socket('business',['candle15m'])
 sample();setInterval(sample,1000)
 `)
 init(liveSignal,onPacket)
}
