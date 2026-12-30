import fs from 'node:fs'
import {page} from './page.mjs'
const source=fs.readFileSync('worker/index.js','utf8').split('const periods=')[0].replaceAll('export ','')
const browser=`
const paperRequest=(()=>{
${source}
 const key='leek.paper.zec.v2'
 const db={prepare:()=>({
 first:()=>JSON.parse(localStorage.getItem(key)||'null'),
 bind:(body,rev)=>({run:()=>{
 const prior=JSON.parse(localStorage.getItem(key)||'null')
 if((prior?.rev||0)!==rev)return {meta:{changes:0}}
 localStorage.setItem(key,JSON.stringify({rev:rev+1,body}))
 return {meta:{changes:1}}
 }})
 })}
 return async(url,options)=>{
 const action=new URL(url,location.href).searchParams.get('action')
 const work=async()=>Response.json(await update(db,action,JSON.parse(options.body||'null')))
 return navigator.locks? navigator.locks.request(key,work):work()
 }
})()
`
let html=page().replaceAll("fetch('/paper?","paperRequest('/paper?").replace('<script>',()=>'<script>'+browser)
 .replace(/<section style="margin-bottom:14px"><details id=historyPanel[\s\S]*?<\/details><\/section>/,'')
 .replace('<script src="/archive.js"></script>','')
 .replace('The hosted engine samples prices while this page is active.','This demo stores balances and journals only in this browser. Keep one page active to sample prices and trade.')
 .replace('SIMULATION ONLY','LOCAL PAPER DEMO')
 .replace('Server unavailable. Retrying.','Browser storage or feed unavailable. Retrying.')
html=html.split('\n').filter(line=>!line.startsWith("const replayTrades=")&&!line.startsWith("$('examples')")&&!line.startsWith('<section><details><summary>Historical replay')).join('\n')
if(html.includes('id=historyPanel')||html.includes("fetch('/paper?"))throw Error('Static isolation failed')
new Function(html.split('<script>')[1].split('</script>')[0])
fs.mkdirSync('public',{recursive:true})
fs.writeFileSync('public/index.html',html)
