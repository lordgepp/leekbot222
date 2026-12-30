// Public checks only. No login, administrative changes or simulated orders.
import assert from 'node:assert/strict'
const base=process.env.API_ORIGIN||'https://leekbot-engine-production.up.railway.app'
const web=process.env.DASHBOARD_ORIGIN||'https://leeks-perp-playground.vercel.app'
async function request(url,opts={}){
 return fetch(url,{signal:AbortSignal.timeout(25000),redirect:'error',...opts})
}
async function get(path){
 const r=await request(base+path,{headers:{Origin:web}})
 assert.equal(r.status,200,path)
 assert.equal(r.headers.get('access-control-allow-origin'),web)
 return r.json()
}
const [health,first,history,bars,site,denied]=await Promise.all([
 get('/health'),get('/state'),get('/history?after=0'),get('/candles?bar=15m'),request(web+'/'),
 request(base+'/control',{method:'POST',body:JSON.stringify({action:'verify'})})])
assert.equal(denied.status,403)
assert.equal(site.status,200)
assert((await site.text()).includes(base))
assert(health.ready&&health.feed==='current','No fresh worker')
assert(Array.isArray(history))
assert(bars.length>0)
await new Promise(r=>setTimeout(r,3500))
const next=await get('/state')
assert(next.runtime.evaluated>first.runtime.evaluated,'Evaluation stalled')
assert(next.runtime.ready&&next.runtime.feed==='current')
console.log('Shared dashboard, origin, health, journal, candles, viewer denial and advancing evaluations passed',next.runtime)
