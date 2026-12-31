import assert from 'node:assert/strict'
import {sizingLab,sizeTick,grid,account,sizePlan,breached,targetDD} from './sizing.mjs'
import {presets} from './core.mjs'
let t=1e6,v=sizingLab(presets,t)
const tick=(last,mark,d=1,wait='',delta=1000,pace=1)=>{
 t+=delta
 sizeTick(v,presets,{quote:{ts:t,last,bid:last-.005,ask:last+.005,mark},nextFunding:t+86400000},t,{pace,d,atr:.5},wait,()=>{})
}
assert.equal(v.rows.length,102)
tick(100,100,1,'Paused');tick(100,100,1,'',1000,1.5);assert.ok(v.rows.every(r=>!r.p))
tick(100,100);assert.ok(v.rows.every(r=>r.p))
tick(101,101);v=JSON.parse(JSON.stringify(v));tick(100,98)
assert.ok(v.rows.every(r=>r.n===1&&r.dd>r.closedDD&&r.liq===1))
tick(100,100,-1);tick(100,102);tick(100,100,-1)
assert.ok(v.rows.every(r=>r.p.scale===(r.adaptive?.5:1)))
tick(88,88,-1);assert.ok(v.rows.every(r=>r.wins===1&&r.n===3))
tick(100,100);tick(100,97,1,'',20000)
assert.ok(v.rows.every(r=>r.excluded===1&&r.liq===2))
for(const m of presets){
 assert.ok(grid(m).includes(m.marginPct*50))
 const r=account(m,100,true),q={ask:100,bid:99.99,mark:100}
 r.cash=1800
 const p=sizePlan(r,m,q,1)
 assert.equal(p.scale,.5)
 assert.ok(!breached(p,99)&&breached(p,98))
}
assert.equal(targetDD,.25)
console.log('Sizing passed · 102 accounts, independent risk cuts, pause, loss, recovery, mark liquidation, drawdown and gaps')
