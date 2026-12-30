"""Validate the downloaded exchange batches and write portable candle blocks."""
from collect import *
import csv,sqlite3
def rows(bar):
 step=STEPS[bar]
 expected=LISTED//step*step
 end=int(Path('raw',bar+'.end').read_text())
 for p in sorted(Path('raw').glob(bar+'_*.json')):
  for x in reversed(json.loads(p.read_text())):
   ts=int(x[0])
   if ts<expected:raise ValueError(('repeated or out of order',bar,ts,expected))
   if ts!=expected:raise ValueError(('gap',bar,ts,expected))
   assert x[-1]=='1'
   o,h,l,c,v=map(float,x[1:6])
   assert 0<l<=min(o,c)<=max(o,c)<=h and v>=0
   yield [ts,o,h,l,c,v]
   expected+=step
 assert expected==end,(bar,expected,end)
def build(bar):
 directory=Path('archive',bar);directory.mkdir(parents=True,exist_ok=True)
 total=0
 def save(block):
  (directory/(str(block[0][0])+'.json')).write_text(json.dumps(block,separators=(',',':')))
 with Path('archive',bar+'.csv').open('w',newline='') as f:
  w=csv.writer(f);w.writerow(['open_utc','open_ms','open','high','low','close','volume_contracts'])
  batch=[]
  for r in rows(bar):
   w.writerow([datetime.datetime.fromtimestamp(r[0]/1000,datetime.timezone.utc).isoformat()]+r)
   batch.append(r);total+=1
   if len(batch)==6000:save(batch);batch=[]
  if batch:save(batch)
 print(bar,total)
def compare(bar,parent):
 step=STEPS[parent];a=iter(rows(bar));r=next(a);ok=0;diff=[]
 for x in rows(parent):
  chunk=[]
  while r and r[0]<x[0]+step:
   chunk.append(r);r=next(a,None)
  if not chunk or chunk[-1][0]+STEPS[bar]!=x[0]+step:break
  values=[chunk[0][1],max(t[2] for t in chunk),min(t[3] for t in chunk),chunk[-1][4],sum(t[5] for t in chunk)]
  if all(abs(y-z)<1e-5 for y,z in zip(values,x[1:])):ok+=1
  else:diff.append((x[0],values,x[1:]))
 print(bar,parent,ok,len(diff),diff[:2])
if __name__=='__main__':
 for b in sys.argv[1:] or STEPS:
  try:build(b)
  except Exception as e:print('Error',b,repr(e));continue
