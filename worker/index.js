// Private paper simulator. All upstream requests are unauthenticated public GETs.
const Z='ZEC-USDT-SWAP', B=900000, fee=.0005, slip=.0004
const sum=a=>a.reduce((x,y)=>x+y,0), hi=a=>Math.max(...a.map(x=>x.h)),lo=a=>Math.min(...a.map(x=>x.l))
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const levels=[0.8,1,1.2]
const volumePace=(ratio,elapsed)=>ratio*B/Math.min(B,Math.max(60000,elapsed))
async function get(path,args={}){
 const url='https://www.okx.com/api/v5/'+path+'?'+new URLSearchParams({instId:Z,...args})
 const r=await fetch(url,{signal:AbortSignal.timeout(12000),cache:'no-store'})
 check(r.ok,path+' HTTP '+r.status)
 const x=await r.json()
 check(x.code==='0'&&x.data?.length&&x.data.every(a=>Array.isArray(a)||a.instId===Z),path+' unavailable')
 return x.data
}
export function candles(list,ms,end,n){
 const a=list.filter(x=>x[8]==='1'&&+x[0]<end).map(x=>({t:+x[0],o:+x[1],h:+x[2],l:+x[3],c:+x[4],v:+x[5]})).sort((x,y)=>x.t-y.t).slice(-n)
 check(a.length===n&&a.every((x,i)=>Object.values(x).every(Number.isFinite)&&x.t===end-(n-i)*ms&&x.l>0&&x.l<=Math.min(x.c,x.o)&&x.h>=Math.max(x.c,x.o)&&x.v>=0),'Candle gap or pending close')
 return a
}
async function series(bar,ms,end,n){
 end=Math.floor(end/ms)*ms
 try{return candles(await get('market/candles',{bar,limit:100}),ms,end,n)}
 catch{return candles(await get('market/history-candles',{bar,after:end,limit:100}),ms,end,n)}
}
export function feature(a){
 const x=a.at(-1),ema=n=>a.reduce((v,y)=>v+2*(y.c-v)/(n+1),a[0].c)
 const recent=a.slice(-20),vol=sum(recent.map(y=>y.v))
 const vw=sum(recent.map(y=>y.v*(y.h+y.l+y.c)/3))/(vol||1)
 const swing=+(hi(a.slice(-5))>hi(a.slice(-10,-5)))-(lo(a.slice(-5))<lo(a.slice(-10,-5)))
 const fast=ema(8),slow=ema(20),prev=a.at(-4).c
 const d=!vol?0:fast>slow&&x.c>vw&&x.c>prev&&swing>=0?1:fast<slow&&x.c<vw&&x.c<prev&&swing<=0?-1:0
 const atr=sum(a.slice(-14).map((y,i)=>Math.max(y.h,a.at(i-15).c)-Math.min(y.l,a.at(i-15).c)))/14
 return {d,vw,fast,slow,atr,rv:x.v*20/(sum(a.slice(-21,-1).map(y=>y.v))||Infinity)}
}
export function patterns(a,v,d){
 const x=a.at(-1),p=a.at(-2),w=a.slice(-26,-1),long=d===1
 const breakout=long?x.c>hi(w):x.c<lo(w)
 const level=(long?hi:lo)(a.slice(-6,-2))
 const retest=(p.c-level)*d>0&&x.l<=level&&level<=x.h&&(x.c-level)*d>0
 const reject=long?x.l<v.vw&&x.c>v.vw:x.h>v.vw&&x.c<v.vw
 const pull=(p.c-p.o)*d<0&&(long?x.c>p.h:x.c<p.l)
 const setup=!d?'':retest?'Retest':breakout?(hi(w)-lo(w)<=2*v.atr?'Compression break':'Breakout'):reject?'VWAP rejection':pull?'Pullback':''
 return {setup,breakout,retest,reject,pull,level,bound:long?hi(w):lo(w),prior:long?p.h:p.l}
}
export function analyze(sets,mins,flow,end){
 const f=sets.map(feature),d=f[0].d,aligned=d?f.filter(x=>x.d===d).length:0
 const a=sets[3],x=a.at(-1),v=f[3],long=d===1
 const verified=[mins[0].o,hi(mins),lo(mins),mins.at(-1).c,sum(mins.map(y=>y.v))].every((y,i)=>Math.abs(y-[x.o,x.h,x.l,x.c,x.v][i])<.00001)
 const at=(list,t)=>list.find(y=>+y[0]===t)
 const u=at(flow,x.t)
 const delta=u&&Math.abs(+u[1]+ +u[2]-x.v)<.00001?u[2]-u[1]:null
 const {setup}=patterns(a,v,d)
 const gates={'Daily + hourly':!!d&&d===f[1].d,'Three aligned':aligned>=3,'Volume ≥ 1×':v.rv>=1,'Directional flow':delta!==null&&delta*d>0,'Price trigger':!!setup&&(x.c-x.o)*d>0,'Verified inputs':verified&&delta!==null}
 return {end,f,d,aligned,delta,verified,setup,gates,stop:Math.round((long?x.l-.01:x.h+.01)*100)/100,bars:a}
}
export async function scan(end){
 const sets=await Promise.all([['1Dutc',96],['1H',4],['30m',2],['15m',1]].map(([bar,n])=>series(bar,B*n,end,60)))
 const [mins,flow]=await Promise.all([series('1m',60000,end,15),get('rubik/stat/taker-volume-contract',{period:'15m',limit:10})])
 return analyze(sets,mins,flow,end)
}
export async function quote(){
 const [[t],[m]]=await Promise.all([get('market/ticker'),get('public/mark-price',{instType:'SWAP'})])
 const q={ts:+t.ts,last:+t.last,bid:+t.bidPx,ask:+t.askPx,mark:+m.markPx,mt:+m.ts}
 check(Object.values(q).every(x=>Number.isFinite(x)&&x>0)&&q.bid<=q.ask,'Invalid quote')
 check([q.ts,q.mt].every(x=>Math.abs(Date.now()-x)<18000),'Stale exchange quote')
 return q
}
export function plan(s,q,budget,mode=null){
 const d=s.d,e=(d===1?q.ask:q.bid)*(1+d*slip),stop=s.stop,liq=e*(1-d*.0095)
 const loss=d*(e-stop)+stop*slip+fee*(e+stop*(1+slip))
 if(!mode&&((e-stop)*d<=0||(stop-liq)*d<=e*.001+stop*slip||loss<=0))return null
 const core=mode?.name==='Core'
 // Four lots per Core entry unit so both exits are exact 0.01 ZEC lots.
 const units=core?25:100
 const marginBudget=mode?(mode.fixedMargin??mode.balance*mode.marginPct*.01):null
 if(mode&&(!(marginBudget>0)||marginBudget>mode.balance))return null
 const size=Math.floor((mode?marginBudget*50/e:Math.min(budget/loss,5000/e))*units)/units
 if(size<.01)return null
 const target=r=>{
  const price=(e*(d+fee)+r)/((d-fee)*(1-d*slip))
  return core||s.full3R?price:(d>0?Math.ceil:Math.floor)(100*price)/100
 }
 // Public ZEC tier 1 snapshot, 2026-12-30. 1 contract = 0.01 ZEC.
 const isolated=s.arm==='T'||s.arm==='MJ',legacy=s.arm==='U'
 if(isolated&&Math.round(size*100)>21250)return null
 const mmr=isolated ? .004:null
 const model=isolated?'tier1':legacy?'legacy':mode?'stop-only':null
 const boundary=isolated?e*(d-1/50)/(d-mmr-fee):legacy||!mode?liq:null
 // Freeze the ATR reading at entry. Never expand the stop on later volatility.
 const adaptive=s.arm==='Y'||s.arm==='AG'
 if(adaptive&&!(Number.isFinite(s.stopATR)&&s.stopATR>0))return null
 const multiple=adaptive?Math.min(1.5,Math.max(1,2*s.stopATR*50/e)):({V:1.25,W:1.5,X:2}[s.arm]??mode?.stopMultiple??1)
 const risk=mode?multiple*e/50:loss
 const reserve=mode?(multiple-1)*size*e/50:0
 const full3R=!!(mode&&s.full3R)
 const reward=full3R?3*risk:core ? .75*e/50:Math.max(3*loss,e/50)
 return {model,mmr,reserve,stopATR:adaptive?s.stopATR:null,holdTrend:s.arm==='S',marginBudget,plannedLoss:size*risk,mode:mode?.name,entryBalance:mode?.balance,d,e,stop:mode?(e*(d+fee)-risk)/((d-fee)*(1-d*slip)):stop,netStop:mode?multiple:null,full3R,partialReturn:full3R?null:core ? .75:null,liq:boundary,size,left:size,tp:target(reward),runner:full3R?null:target(Math.max(.06*e,1.5*reward)),margin:size*e/50,fees:e*size*fee,gross:0,setup:s.setup,opened:q.ts,first:false}
}
const startingBalance=2000
function fund(){return {startingBalance,balance:startingBalance}}
function rebase(account){
 if(account.customCapital||account.startingBalance===startingBalance)return
 account.balance+=startingBalance-(account.startingBalance??1000)
 account.startingBalance=startingBalance
}
export function initial(){return {...fund(),paused:false,log:[],trades:[],lost:0,streak:0,lastDecision:0}}
function log(s,t,what,detail){s.log.unshift({t,what,detail});s.log.length=Math.min(s.log.length,300)}
export function manual(s,q,t,order=null){
 const m=s.manual??={...fund(),trades:[],position:null}
 const p=m.position
 if(order){
  if(!q||!['ts','last','bid','ask','mark','mt'].every(k=>Number.isFinite(q[k])&&q[k]>0)||q.bid>q.ask||[q.ts,q.mt].some(v=>Math.abs(t-v)>15000)||q.ts<(s.quote?.ts||0))return 'Refresh the quote and retry.'
  if(order.close&&(!p||p.id!==order.id))return 'Position has already changed.'
  if(!order.close){
   if(p||m.trades.some(r=>r.id===order.id))return 'Order already processed or position occupied.'
   const {d,margin,lev,stop,tp,id}=order
   if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(String(id))||![-1,1].includes(d)||!Number.isInteger(lev)||lev<1||lev>50||!Number.isFinite(margin)||margin<1||margin>m.balance)return 'Check the margin or leverage.'
   const e=(d>0?q.ask:q.bid)*(1+d*slip),size=Math.floor(margin*lev/e*100)/100
   const liq=e*(1-d*(1/lev-.0105))
   if(size<.01||size*e*(1/lev+fee)>m.balance)return 'Check available funds including the entry fee and minimum size of 0.01 ZEC.'
   if((q.mark-liq)*d<=0)return 'Mark price is beyond the liquidation estimate.'
   if(stop!==null&&(!Number.isFinite(stop)||stop<=0||(e-stop)*d<=0||(stop-liq)*d<=0||(q.last-stop)*d<=0))return 'Stop must sit between entry and liquidation on the loss side.'
   if(tp!==null&&(!Number.isFinite(tp)||tp<=0||(tp-e)*d<=0||(tp-q.last)*d<=0))return 'Target must be beyond entry on the profit side.'
   m.position={id,d,e,size,lev,margin:size*e/lev,stop,tp,liq,opened:t,seen:t,fee:size*e*fee}
   return
  }
 }
 if(!p)return
 if(t-p.seen>30000)p.gap=true
 p.seen=t
 const d=p.d
 const why=(q.mark-p.liq)*d<=0?'Liquidation estimate':p.stop!==null&&(q.last-p.stop)*d<=0?'Stop':p.tp!==null&&(q.last-p.tp)*d>=0?'Target':order?.close?'Manual close':''
 if(!why)return
 const fill=(d>0?q.bid:q.ask)*(1-d*slip),fees=p.fee+fill*p.size*fee,net=(fill-p.e)*d*p.size-fees+(p.funding||0)
 m.balance+=net
 m.trades.unshift({...p,fill,exit:t,fees,net,why})
 m.trades.length=Math.min(300,m.trades.length)
 m.position=null
}
export function liveSignal(packet,t){
 const end=Math.floor(t/B)*B,x=packet?.live,u=packet?.tape
 if(!x||x.t!==end||![x.o,x.h,x.l,x.c,x.v,x.seen].every(Number.isFinite)||x.seen<end||Math.abs(t-x.seen)>15000||
 x.l<=0||x.l>Math.min(x.o,x.c)||x.h<Math.max(x.o,x.c)||x.v<=0)return null
 const history=candles(packet.sets[3],B,end,20)
 const mean=sum(history.map(b=>b.v))/20
 if(!(mean>0))return null
 const rv=x.v/mean,pace=volumePace(rv,t-end)
 const fresh=u?.t===end&&u.tradeTime>=end&&Math.abs(t-u.tradeTime)<10000&&[u.buy,u.sell].every(n=>Number.isFinite(n)&&n>=0)
 const delta=fresh?u.buy-u.sell:null
 const d=Math.sign(delta||x.c-x.o)
 const setup=delta?'Taker pressure':'15m candle direction'
 const gates={'Volume ≥ 1×':pace>=1,'Side available':!!d,'Verified inputs':true}
 return {end:end+B,live:true,pace,d,delta,setup,gates,aligned:0,f:[null,null,null,{rv}],candle:{o:x.o,c:x.c,v:x.v},mean}
}
export function review(s,t){
 const lab=s.lab
 const scores=lab.trials.map(v=>v.trades.slice(0,20))
 if(scores.some(rows=>rows.length<20)||lab.trials.some(v=>v.position)||s.position)return
 const totals=scores.map(rows=>sum(rows.map(r=>r.net)))
 const best=totals.indexOf(Math.max(...totals)),current=levels.indexOf(lab.level)
 const positive=rows=>sum(rows.map(r=>r.net))>0
 const promote=best!==current&&totals[best]>totals[current]+20&&positive(scores[best].slice(0,10))&&positive(scores[best].slice(10))
 const before=lab.level
 lab.suggested=promote?levels[best]:1
 lab.rounds++
 lab.last={t,totals,before,after:lab.suggested}
 log(s,t,'Strategy review',before+'× · trial preference '+lab.suggested+'× · 20 closes per variant · net '+totals.map(v=>v.toFixed(2)).join(' / '))
 for(const v of lab.trials)v.trades=[]
}
function tune(a,threshold){
 if(!a?.f?.[3])return a
 const gates={...a.gates}
 const key=Object.keys(gates).find(k=>k.startsWith('Volume ≥'))
 if(key)delete gates[key]
 gates['Volume ≥ '+threshold+'×']=(a.pace??a.f[3].rv)>=threshold
 return {...a,gates,threshold}
}
function paceLab(s){
 if(s.lab?.version!==3){
  if(s.lab || s.signal?.gates?.['Rising open interest']!==undefined){
   s.signal=null
   s.scanError=''
   s.attempt=0
  }
  s.lab={version:3,level:1,rounds:0,trials:levels.map(()=>initial())}
 }
 return s.lab
}
export function tick(s,q,t,live=null){
 manual(s,q,t)
 const lab=paceLab(s)
 for(const [i,v] of [...lab.trials,s].entries()){
  const level=levels[i]??lab.level
  v.paused=s.paused;v.started=s.started
  const prior=v.position
  const bar=s.signal?.f?null:s.signal

  execute(v,q,t,bar)
  if(live&&!prior&&!v.position)execute(v,q,t,tune(live,level))
  if(v!==s){
   v.log=[]
   v.trades=v.trades.filter(r=>!r.gap).slice(0,20).map(r=>({net:r.net,exit:r.exit}))
  }
 }
 review(s,t)
}
function skip(s,t,a,why){
 s.reason=why
 if(s.skipBar!==a.end||s.skipReason!==why){
  s.skipBar=a.end;s.skipReason=why
  log(s,t,'Skipped',a.pace.toFixed(3)+'× · '+why)
 }
}
export function execute(s,q,t,a){
 const limits=s.limits??{daily:30,streak:3,risk:5}
 const day=Math.floor(t/86400000)
 if(s.day!==day){s.day=day;s.lost=s.streak=s.lossCount=0}
 const p=s.position
 const gap=s.quote&&q.ts-s.quote.ts>30000
 s.quote=q
 if(p){
  if(gap&&!p.gap){p.gap=true;log(s,t,'Data gap','Position marked incomplete. Review the sampled exit.')}
  const d=p.d,price=d===1?q.bid:q.ask
  if(p.netStop&&!p.first){
   // Executable quote that would realize the net stop after both fees and settled funding.
   p.stop=(d*p.e*p.left+p.fees-p.gross-(p.funding||0)-p.netStop*p.margin)/((d-fee)*(1-d*slip)*p.left)
  }
  if(p.full3R){
   // Net 3R on the whole entry after paid fees, funding and modeled exit costs.
   p.tp=(d*p.e*p.left+p.fees-p.gross-(p.funding||0)+3*p.plannedLoss)/((d-fee)*(1-d*slip)*p.left)
  }
  if(p.partialReturn&&!p.exitRule){
   // Allocate pre-partial funding pro rata. Later settlements belong to the runner alone.
   const carried=p.fundingAtPartial??(p.funding||0)
   const fundingPerUnit=carried/p.size+((p.funding||0)-carried)/p.left
   const level=r=>(p.e*(d+fee+r/50)-fundingPerUnit)/((d-fee)*(1-d*slip))
   if(!p.first)p.tp=level(p.partialReturn)
   p.runner=level(3)
  }
  const trigger=p.netStop?price:q.last
  if(p.model==='tier1'){
   const carried=p.fundingAtPartial??(p.funding||0)
   const perUnit=carried/p.size+((p.funding||0)-carried)/p.left
   p.liq=(p.e*(d-1/50)-perUnit)/(d-p.mmr-fee)
  }
  const why=p.liq!=null&&(q.mark-p.liq)*d<=0?'Liquidation estimate':
   (trigger-p.stop)*d<=0?'Stop':p.structuralExit&&!(p.structuralExit==='Target'&&(trigger-p.runner)*d>=0)?p.structuralExit:p.holdTrend?(p.trendExit?'15m reversal':''):
   (p.full3R||p.exitRule?.fraction===1)&&(trigger-p.tp)*d>=0?'Full target':
   p.runner!=null&&(trigger-p.runner)*d>=0?'Runner':!p.first&&(trigger-p.tp)*d>=0?'Target':''
  if(why){
   const remain=why==='Target'?(p.exitRule?Math.floor(p.size*(1-p.exitRule.fraction)*100+1e-8)/100:p.partialReturn?p.size/4:Math.floor(p.size*25)/100):0
   const qty=p.left-remain,fill=price*(1-d*slip)
   p.fills.push({t,why,qty,fill,quote:q})
   p.gross+=qty*d*(fill-p.e);p.fees+=fill*qty*fee;p.left=remain
   log(s,t,why,qty.toFixed(2)+' ZEC at '+fill.toFixed(3))
   if(remain){
    p.first=true;p.stop=p.e;p.fundingAtPartial=p.funding||0
    if(p.exitRule){
     const zero=(p.e*(d+fee)-p.fundingAtPartial/p.size)/((d-fee)*(1-d*slip))
     if((zero-p.stop)*d>0)p.stop=zero
     p.bestQuote=price
    }
   }
   else{
    const net=p.gross-p.fees+(p.funding||0);s.balance+=net;s.lost+=Math.max(-net,0);s.streak=net<0?s.streak+1:0;if(net<0)s.lossCount=(s.lossCount||0)+1
    s.trades.unshift({...p,net,why,fill,exit:t});s.trades=s.trades.slice(0,300);s.position=null;s.reason=why+' · Position closed'
   }
  }
 }
 if(!a||s.lastDecision>=(a.slotEnd??a.end)||(!a.live&&a.end>q.ts))return
 if(a.live){
  if(Math.floor(t/B)*B+B!==a.end||p||s.paused||a.pace<a.threshold)return
  if(!a.d)return skip(s,t,a,'No direction yet')
  if(![q.ts,q.mt].every(v=>Number.isFinite(v)&&Math.abs(t-v)<18000))return skip(s,t,a,'Stale execution quote')
  a.stop=(a.d>0?q.ask:q.bid)*(1+a.d*slip)*(1-a.d*.004)
 }
 if(!a.gates['Verified inputs']){
  if(s.lastMissing!==a.end){log(s,t,'Waiting',a.missing||'Full bar of verified trade volume required');s.lastMissing=a.end;s.reason='Incomplete market inputs'}
  return
 }
 if(!a.live)s.lastDecision=a.end
 let block=Object.keys(a.gates).find(k=>!a.gates[k])
 if(s.paused)block='Entries paused'
 else if(p)block='Position occupied'
 else if(t-a.end>120000||a.end<s.started)block='Waiting for next close'
 else if(s.lost>=limits.daily||s.streak>=limits.streak||s.balance<=0)block='Daily risk limit'
 else if(limits.fixedMargin>s.balance)block='Insufficient paper balance for fixed margin'
 const mode=(limits.marginPct||limits.fixedMargin)?{...limits,balance:s.balance}:null
 const next=block?null:plan(a,q,mode?Infinity:Math.min(limits.risk,limits.daily-s.lost,s.balance*.01),mode)
 if(mode&&!next&&!block)block='Stop buffer or minimum size blocks this mode'
 if(a.live){
  if(!next)return skip(s,t,a,block||'Size too small or stop outside buffer')
  if(next.margin+next.reserve+next.fees>s.balance)return skip(s,t,a,'Insufficient paper margin')
  if((next.liq!=null&&(q.mark-next.liq)*a.d<=0)||(q.mark-next.stop)*a.d<=0||((a.d>0?q.bid:q.ask)-next.stop)*a.d<=0)return skip(s,t,a,'Spread or mark beyond stop')
 }
 if(!next){s.reason=block||'Stop or liquidation buffer';log(s,t,'Skipped',s.reason);return}
 s.lastDecision=a.slotEnd??a.end
 a.stop=next.stop
 next.opened=t;next.live=!!a.live;next.threshold=a.threshold;next.fills=[];next.initialStop=next.stop;next.entryQuote=q
 next.signal={end:a.end,setup:a.setup,frames:a.f,pace:a.pace,mean:a.mean,candle:a.candle,delta:a.delta,checks:a.gates}
 s.position=next;s.reason='Position open'
 log(s,t,a.d>0?'Long opened':'Short opened',(a.live?a.pace.toFixed(3)+'× · ':'')+a.setup+' · '+next.size.toFixed(2)+' ZEC at '+next.e.toFixed(3))
}
export function observe(packet,end){
 const {sets,mins,stats}=packet
 const rows=[96,4,2,1].map((n,i)=>candles(sets[i],B*n,Math.floor(end/(B*n))*B*n,60))
 const small=candles(mins,60000,end,15)
 const ok=stats&&stats.t===end-B&&stats.full&&[stats.buy,stats.sell].every(x=>Number.isFinite(x)&&x>=0)
 const result=analyze(rows,small,ok?[[stats.t,stats.sell,stats.buy]]:[],end)
 if(stats?.t===end-B&&[stats.buy,stats.sell].every(y=>Number.isFinite(y)&&y>=0)){
  result.observed={buy:stats.buy,sell:stats.sell}
 }
 result.missing=!result.verified?'1m candles do not match 15m':!stats||stats.t!==end-B?'Missing 15m trade sample':!stats.full?'Incomplete trade stream':result.delta==null?'Trade totals differ from candle volume':''
 return result
}
export async function update(db,action,packet){
 const row=await db.prepare('SELECT rev,body FROM desk WHERE id=1').first()
 const s=row?JSON.parse(row.body):initial(),t=Date.now(),end=Math.floor(t/B)*B
 rebase(s)
 paceLab(s)
 s.manual??={...fund(),trades:[],position:null}
 rebase(s.manual)
 if(!s.started)s.started=t
 if(action==='read')return s
 if(action==='capital'){
  const value=packet?.amount
  if(s.position||!Number.isFinite(value)||value<1||value>1e8)return {rejected:'Use 1–100,000,000 paper USDT while flat.'}
  const change=Math.round(value*100)/100-s.startingBalance
  if(s.balance+change<=0)return {rejected:'Starting amount must cover previous losses.'}
  s.balance+=change;s.startingBalance+=change;s.customCapital=true
  log(s,t,'Paper capital adjusted',s.startingBalance.toFixed(2)+' USDT · P&L preserved')
 }else if(action==='manual'){
  if(!packet?.order)return {rejected:'Missing order'}
  const rejected=manual(s,packet.quote,t,packet.order)
  if(rejected)return {rejected}
 }else if(action==='pause'||action==='resume'){
  s.paused=action==='pause';log(s,t,s.paused?'Entries paused':'Entries resumed','Position exits stay active')
 }else{
  if(t-s.checked<800&&!packet?.live&&!s.position&&!s.manual?.position)return s
  if(packet){
   if(packet.mins&&packet.sets&&(!s.signal?.gates['Verified inputs']||s.signal.end!==end)){
    try{
     s.signal=observe(packet,end)
     s.scanError=s.signal.gates['Verified inputs']?'':'Collecting a full 15m of trades. Incomplete bars are skipped.'
    }catch{s.scanError='Closed candles pending. Retrying verification.'}
   }
   if(s.signal?.end!==end)s.scanError='Refreshing closed candles from OKX'
   const q=packet.quote
   let live=null
   try{live=liveSignal(packet,t)}catch{}
   if(live)s.observation={at:t,pace:live.pace,d:live.d,source:live.setup}
   if(live?.pace>=1&&!s.position&&!s.paused&&s.lastDecision<live.end&&(!q||![q.ts,q.mt].every(v=>Math.abs(t-v)<18000)))skip(s,t,live,'Waiting for fresh quote and mark')
   if(q&&['ts','last','bid','ask','mark','mt'].every(k=>Number.isFinite(q[k])&&q[k]>0)&&q.bid<=q.ask&&[q.ts,q.mt].every(v=>Math.abs(t-v)<18000)){
    if(!s.quote||q.ts>=s.quote.ts){

     tick(s,q,t,live);s.error=''
    }
   }else if(!s.quote||t-s.quote.ts>18000)s.error='Waiting for a fresh price and mark from OKX'
   s.checked=t
  }else{
  if(s.signal?.end!==end||!s.signal?.gates['Verified inputs']){
   if(!s.attempt||t-s.attempt>15000||s.attempt<end){
    s.attempt=t
    try{s.signal=await scan(end);s.scanError=s.signal.gates['Verified inputs']?'':'Waiting for matching trade volume'}
    catch(e){s.scanError='Candle verification pending · '+e.message.slice(0,72)}
   }
  }
  try{
   const q=await quote()
   if(s.signal?.end!==end)s.lastDecision=Math.max(s.lastDecision,end-B)
   tick(s,q,Date.now());s.error=''
  }catch(e){s.error='Quote unavailable · '+e.message.slice(0,70)}
  s.checked=Date.now()
  }
 }
 const result=await db.prepare('INSERT INTO desk(id,rev,body) VALUES(1,1,?) ON CONFLICT(id) DO UPDATE SET rev=desk.rev+1,body=excluded.body WHERE desk.rev=?').bind(JSON.stringify(s),row?.rev||0).run()
 if(!result.meta.changes){if(action==='manual')return {rejected:'Desk refreshed. Check your position before retrying.'};if(action==='pause'||action==='resume')throw Error('Retry control');return update(db,'read')}
 return s
}
const periods={'1m':60000,'15m':B,'30m':2*B,'1H':4*B,'1Dutc':96*B}
const listed=1762398900578
export async function archive(db,request){
 const url=new URL(request.url),bar=url.searchParams.get('bar'),ms=periods[bar]
 const response=x=>Response.json(x,{headers:{'cache-control':'no-store'}})
 if(request.method==='GET'&&!bar){
  const rows=await db.prepare('SELECT bar,min(first_ms) AS start,max(last_ms) AS end,sum(qty) AS n FROM candle_blocks GROUP BY bar').all()
  return response(rows.results.filter(r=>r.start===Math.floor(listed/periods[r.bar])*periods[r.bar]&&r.n===(r.end-r.start)/periods[r.bar]+1&&(r.bar!=='1m'||r.n>=602676)))
 }
 if(!Number.isInteger(ms))return new Response('Unknown interval',{status:400})
 if(request.method==='GET'){
  const end=Number(url.searchParams.get('end')||Date.now()),n=Math.min(1200,Math.max(1,Number(url.searchParams.get('n')||120)))
  if(!Number.isSafeInteger(end)||!Number.isInteger(n))return new Response('Invalid window',{status:400})
  const first=end-(n-1)*ms
  const data=await db.prepare('SELECT payload FROM candle_blocks WHERE bar=? AND first_ms<=? AND last_ms>=? ORDER BY first_ms').bind(bar,end,Math.floor(first/ms)*ms).all()
  return response(data.results.flatMap(x=>JSON.parse(x.payload)).filter(x=>x[0]<=end).slice(-n))
 }
 if(request.method!=='POST'||request.headers.get('X-ZEC')!=='paper'||(request.headers.get('origin')&&request.headers.get('origin')!==url.origin))return new Response('Denied',{status:403})
 const a=await request.json()
 if(!Array.isArray(a)||!a.length||a.length>6000)return new Response('Batch size',{status:400})
 const start=a[0][0],end=a.at(-1)[0],listing=Math.floor(listed/ms)*ms
 if(start<listing||start%ms!==0||end+ms>Date.now()||!a.every((r,i)=>Array.isArray(r)&&r.length===6&&r.every(Number.isFinite)&&r[0]===start+i*ms&&r[3]>0&&r[3]<=Math.min(r[1],r[4])&&r[2]>=Math.max(r[1],r[4])&&r[5]>=0))return new Response('Incomplete or invalid batch',{status:422})
 // The initial full minute import is divided into immutable, non-overlapping slots.
 // Do not expose the minute series to readers until every slot has arrived.
 if(bar==='1m'&&start<1798559460000){
  if((start-listing)%(6000*ms)!==0||a.length!==Math.min(6000,(1798559460000-start)/ms))return new Response('Invalid slot',{status:422})
  const staged=await db.prepare('INSERT OR IGNORE INTO candle_blocks VALUES(?,?,?,?,?)').bind(bar,start,end,a.length,JSON.stringify(a)).run()
  return response({appended:staged.meta.changes?a.length:0})
 }
 const result=await db.prepare('INSERT OR IGNORE INTO candle_blocks (bar,first_ms,last_ms,qty,payload) SELECT ?,?,?,?,? WHERE COALESCE((SELECT max(last_ms)+? FROM candle_blocks WHERE bar=?),?)=?').bind(bar,start,end,a.length,JSON.stringify(a),ms,bar,listing,start).run()
 return response({appended:result.meta.changes?a.length:0})
}
export default {async fetch(req,env){
 const u=new URL(req.url)
 if(u.pathname==='/archive.js')return new Response(ARCHIVE_JS,{headers:{'content-type':'text/javascript;charset=utf-8','cache-control':'no-store'}})
 if(u.pathname==='/archive')return archive(env.DB,req)
 if(u.pathname==='/')return new Response(PAGE,{headers:{'content-type':'text/html;charset=UTF-8','cache-control':'no-store','referrer-policy':'no-referrer'}})
 if(u.pathname!=='/paper'||req.method!=='POST'||req.headers.get('X-ZEC')!=='paper'||(req.headers.get('origin')&&req.headers.get('origin')!==u.origin))return new Response('Denied',{status:403})
 try{
 const action=u.searchParams.get('action')
 const packet=['manual','tick','capital'].includes(action)?await req.json():null
 if(!['read','pause','resume','tick','manual','capital'].includes(action)||action==='tick'&&!packet)return new Response('Invalid',{status:400})
 return Response.json(await update(env.DB,action,packet),{headers:{'cache-control':'no-store'}})}
 catch{return new Response('Retry',{status:503})}
}}
