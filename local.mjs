import {runFeed} from './feed.mjs'
import {liveSignal} from './worker/index.js'
import {page} from './page.mjs'
import {DatabaseSync} from 'node:sqlite'
import http from 'node:http'
import fs from 'node:fs'
import {update,archive} from './worker/index.js'
const db=new DatabaseSync(process.env.PAPER_DB||'paper.sqlite')
if(!db.prepare("SELECT name FROM sqlite_master WHERE name='desk'").get())db.exec(fs.readFileSync('drizzle/0001_watch.sql','utf8'))
if(!db.prepare("SELECT name FROM sqlite_master WHERE name='candle_blocks'").get())db.exec(fs.readFileSync('drizzle/0002_archive.sql','utf8'))
const DB={prepare(sql){const st=db.prepare(sql);return {first:()=>st.get(),all:()=>({results:st.all()}),bind:(...args)=>({run:()=>({meta:st.run(...args)}),all:()=>({results:st.all(...args)})})}}}
let pending=false
async function sample(){
 if(pending)return
 pending=true
 try{const s=await update(DB,'tick');console.log(new Date().toISOString(),s.quote?.last,s.error||s.scanError||s.reason||'warming')}catch(e){console.error(e.message)}finally{pending=false}
}
const preview=process.argv.includes('--strictPort')
if(fs.existsSync('archive')){
 const insert=db.prepare('INSERT OR IGNORE INTO candle_blocks VALUES(?,?,?,?,?)')
 for(const k of ['15m','30m','1H','1Dutc','1m']){
  const dir='archive/'+k
  if(!fs.existsSync(dir)||db.prepare('SELECT 1 FROM candle_blocks WHERE bar=?').get(k))continue
  for(const file of fs.readdirSync(dir).filter(x=>x.endsWith('.json')).sort()){
   const raw=fs.readFileSync(dir+'/'+file,'utf8'),a=JSON.parse(raw)
   insert.run(k,a[0][0],a.at(-1)[0],a.length,raw)
  }
 }
}
async function storeNewBars(){
 const saved=await DB.prepare('SELECT bar,max(last_ms) AS t FROM candle_blocks GROUP BY bar').all()
 for(const {bar,t} of saved.results){
  const step={'1m':60000,'15m':900000,'30m':1800000,'1H':3600000,'1Dutc':86400000}[bar]
  let start=t+step
  const end=Math.floor(Date.now()/step)*step
  for(let i=0;i<12&&start<end;i++){
   try{
    const limit=Math.min(300,(end-start)/step)
    const u='https://www.okx.com/api/v5/market/history-candles?'+new URLSearchParams({instId:'ZEC-USDT-SWAP',bar,limit,after:start+step*limit})
    const r=await fetch(u,{signal:AbortSignal.timeout(12000)})
    if(!r.ok)break
    const a=(await r.json()).data.filter(x=>x[8]==='1'&&+x[0]>=start&&+x[0]<end).map(x=>x.slice(0,6).map(Number)).reverse()
    if(!a.length||a[0][0]!==start)break
    const result=await archive(DB,new Request('http://localhost/archive?bar='+bar,{method:'POST',headers:{'X-ZEC':'paper'},body:JSON.stringify(a)}))
    if(!result.ok||!(await result.json()).appended)break
    start+=a.length*step
    await new Promise(resolve=>setTimeout(resolve,450))
   }catch{break}
  }
 }
 setTimeout(storeNewBars,60000)
}
if(!preview){runFeed(liveSignal,p=>update(DB,"tick",p));storeNewBars()}
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 if(req.url==='/archive.js'){res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync('archive.js'))}
 if(req.url.startsWith('/archive')){
  try{
   let body='';for await(const chunk of req)body+=chunk
   const response=await archive(DB,new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,body:body||undefined}))
   res.writeHead(response.status,{'content-type':response.headers.get('content-type')});res.end(await response.text())
  }catch{res.writeHead(400);res.end()}
  return
 }
 if(req.url==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');return res.end(page())}
 if(req.method!=='POST'||req.headers['x-zec']!=='paper'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)){res.writeHead(403);return res.end()}
 const action=new URL(req.url,'http://localhost').searchParams.get('action')
 try{let body='';for await(const chunk of req)body+=chunk
 const s=await update(DB,['resume','pause','manual','capital'].includes(action)?action:preview?'tick':'read',(preview||action==='manual'||action==='capital')&&body?JSON.parse(body):null);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(s))}
 catch{res.writeHead(503);res.end()}
}).listen(Number(process.argv.includes('--port')?process.argv[process.argv.indexOf('--port')+1]:process.env.PORT||8787),'127.0.0.1',()=>console.log('Paper desk listening'))
