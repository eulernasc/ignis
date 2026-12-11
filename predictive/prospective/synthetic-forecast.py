import json,sys,random
from datetime import date,timedelta
from pathlib import Path
import hashlib
today=date.today()
lead=7-today.weekday()
start=today+timedelta(days=lead)
rng=random.Random(92)
features="margin delta prior_margin age gap duration prior_duration heavy light history_count history_mean history_volatility history_weighted history_low_fraction history_min history_max margin_vs_history".split()
def rows(weeks,n):
    out=[]
    for w in weeks:
        for i in range(n):
            y=i%2
            x=[rng.gauss(2-4*y,1) for _ in features]
            out.append({"cut":-7*w,"available":-7*w+lead+6,"x":x,"y":y})
    return out
query=[{"id":hashlib.sha256(str(i).encode()).hexdigest(),"x":[rng.gauss(0,1) for _ in features]} for i in range(12)]
payload={"schema":"ignis-forecast-input-v1","source":"current_snapshot_only","batchId":"1"*64,"capturedOn":today.isoformat(),"targetStart":start.isoformat(),"targetEnd":(start+timedelta(days=6)).isoformat(),"leadDays":lead,"features":features,"train":rows([10,9,8,7],16),"calibration":rows([4,3],16),"query":query}
Path(sys.argv[1]).write_text(json.dumps(payload))
