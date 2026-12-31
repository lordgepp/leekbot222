import assert from 'node:assert/strict'
import {createLab,tickLab} from './filters.mjs'
import {presets} from './core.mjs'
const day=86400000
let v,events=[],t=100000
function init(){v=createLab(t,presets)}
function tick(price=100,pace=1,atr=.5,d=1,reason='',gap=1000){
 t+=gap
 tickLab(v,presets,{quote:{ts:t,last:price,mark:price,bid:price-.005,ask:price+.005},nextFunding:t+day},t,{pace,atr,d,regime:'Strong bullish'},reason,(kind,value)=>events.push(structuredClone({kind,value})))
}
init();tick(100,1,.5,1,'Paused');assert.equal(events.length,0)
tick();assert.equal(events.length,36)
tick();assert.equal(events.length,36)
v=JSON.parse(JSON.stringify(v))
tick(112)
for(const m of presets){
 const r=v.rows[m.name+'/Both B']
 assert.ok(r.p.hit&&r.p.left>0&&r.p.left<r.p.n)
 assert.equal(v.rows[m.name+'/G'].n,1)
}
tick(99)
assert.equal(v.rows['Fast/Both B'].n,1)
assert.ok(v.rows['Fast/Both B'].balance>2000)
init();tick(100,1.5,1)
assert.ok(v.rows['Core/G'].p&&!v.rows['Core/Pace'].p&&!v.rows['Core/ATR'].p)
tick(100,3,.99,-1)
assert.ok(v.rows['Core/Both B'].p&&!v.rows['Core/Regime'].p)
tick(101.7);assert.equal(v.rows['Max/Isolated'].liq,1)
assert.ok(v.rows['Max/Both B'].p)
tick(105,1,.5,1,'',20000);assert.equal(v.rows['Max/Both B'].excluded,1)
init();v.rows['Core/Half risk'].run=2
v.rows['Core/Both'].train={n:31,r:9,peak:10,dd:4}
tick(100,1,.5,1,'',28*day)
assert.equal(v.rows['Core/Walk'].p.policy,'Both')
assert.equal(v.rows['Fast/Walk'].p.policy,'G')
assert.equal(v.rows['Core/Half risk'].p.scale,.5)
v.rows['Fast/Both B'].p.opened-=day
tick();assert.equal(v.rows['Fast/Both B'].n,1)
console.log('36 research accounts, entries, restart, sizing, folds, partials, timer, gaps and isolated exits passed')
