"""Resumable OKX history import. Public, fixed ZEC perpetual."""
import json,subprocess,concurrent.futures,time,sys,datetime
from pathlib import Path
from decimal import Decimal
from threading import Lock
SYMBOL='ZEC-USDT-SWAP'
LISTED=1762398900578
STEPS={'15m':900000,'30m':1800000,'1H':3600000,'1Dutc':86400000,'1m':60000}
lock=Lock()
def fetch(job):
 bar,end=job
 path=Path('raw')/f'{bar}_{end}.json'
 if path.exists():return
 url=f'https://www.okx.com/api/v5/market/history-candles?instId={SYMBOL}&bar={bar}&after={end}&limit=300'
 for i in range(4):
  try:
   with lock:time.sleep(.18 if bar=='1m' else .25)
   data=json.loads(subprocess.check_output(['curl','-qfsS','--max-time','22',url]))
   assert data['code']=='0' and data['data']
   assert all(len(x)==9 and x[8]=='1' and int(x[0])<end and int(x[0])%STEPS[bar]==0 for x in data['data'])
   path.write_text(json.dumps(data['data']))
   return
  except Exception as e:time.sleep(2**i)
 print('retry needed',job,flush=True)
def run(bars):
 Path('raw').mkdir(exist_ok=True)
 jobs=[]
 for bar in bars:
  step=STEPS[bar];end=int(time.time()*1000)//step*step
  cfg=Path('raw')/(bar+'.end')
  if not cfg.exists():cfg.write_text(str(end))
  jobs.extend((bar,t) for t in range(int(cfg.read_text()),LISTED//step*step,-300*step))
 print('pages',len(jobs),flush=True)
 with concurrent.futures.ThreadPoolExecutor(26 if bars==['1m'] else 8) as pool:
  for i,x in enumerate(pool.map(fetch,jobs)):
   if i%25==0:print(i,flush=True)
if __name__=='__main__':run(sys.argv[1:] or ['1Dutc','15m','1H','30m'])
