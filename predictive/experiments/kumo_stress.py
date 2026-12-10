"""Independent synthetic stress benchmark. No credentials, real records or Firebase."""
import argparse, json, math, random, time
from pathlib import Path
import pandas as pd
import torch
import sdm
import importlib.metadata as metadata

parser=argparse.ArgumentParser()
parser.add_argument("--size",choices=["small","medium","large"],required=True)
parser.add_argument("--out",required=True)
args=parser.parse_args()
rng=random.Random(271828)
torch.set_num_threads(2)
torch.manual_seed(0)
groups={"pesada":(90,1.65,400),"leve":(93,11.5,130),"maquinas":(95,12,8)}
scenarios=["stable","gradual","shock","recovery","seasonal","variable","sparse","late"]
records={}
for n in range(32):
    group=list(groups)[n%3]
    limit,meta,base_activity=groups[group]
    scenario=scenarios[n%len(scenarios)]
    center=rng.uniform(92,110)
    phase=rng.randrange(21)
    onset=rng.randrange(34,103)
    rows=[]
    for d in range(126):
        seasonal=math.sin((d+phase)*2*math.pi/21)
        value=center+rng.gauss(0,2.5)
        if scenario=="gradual": value-=max(0,d-onset)*0.32
        if scenario=="shock": value-=18 if (d+phase)%37 in range(24,35) else 0
        if scenario=="recovery": value+=-18 if onset<=d<onset+15 else 0
        if scenario=="seasonal": value+=12*seasonal
        if scenario=="variable": value+=rng.gauss(0,7)-5*(seasonal<0)
        if scenario=="sparse" and rng.random()<.40: continue
        if rng.random()<.04: continue
        delay=rng.randrange(1,6) if scenario=="late" else rng.choice([1,1,1,2,3])
        activity=base_activity*rng.uniform(.7,1.3)
        factor=max(40,value)/100
        liters=activity*meta/factor if group=="maquinas" else activity/(meta*factor)
        rows.append((d,d+delay,activity,liters))
    records[n]=(group,limit,meta,rows)

def summarize(group,meta,rows):
    a=sum(r[2] for r in rows); l=sum(r[3] for r in rows)
    return 100*(meta/(l/a) if group=="maquinas" else (a/l)/meta)

def dataset(cuts):
    result=[]
    for cut in cuts:
        for id,(group,limit,meta,rows) in records.items():
            recent=[r for r in rows if cut-7<=r[0]<cut and r[1]<=cut]
            prior=[r for r in rows if cut-14<=r[0]<cut-7 and r[1]<=cut]
            future=[r for r in rows if cut<r[0]<=cut+7 and r[1]<=cut+12]
            if min(len(recent),len(prior),len(future))<4: continue
            e=summarize(group,meta,recent); p=summarize(group,meta,prior)
            actual=summarize(group,meta,future)
            daily=[summarize(group,meta,[r]) for r in recent]
            result.append({"cut":cut,"asset":id,"available":cut+12,"target":int(actual<limit),
                "group":group,"margin":e-limit,"prior_margin":p-limit,"delta":e-p,
                "recent_min_margin":min(daily)-limit,"recent_max_margin":max(daily)-limit,
                "volatility":float(pd.Series(daily).std(ddof=0)),
                "activity_ratio":sum(r[2] for r in recent)/sum(r[2] for r in prior),
                "observations":len(recent),"late_fraction":sum(r[1]-r[0]>1 for r in recent)/len(recent)})
    return result

features=["group","margin","prior_margin","delta","recent_min_margin","recent_max_margin","volatility","activity_ratio","observations","late_fraction"]
context=dataset([21,28,35,42,49,56])
cal=dataset([70,77])
test=dataset([91,98,105,112])
assert max(x["available"] for x in context)<min(x["cut"] for x in cal)
assert max(x["available"] for x in cal)<min(x["cut"] for x in test)
for split in (context,cal,test):
    assert len(split)>20 and {x["target"] for x in split}=={0,1}
print("COUNTS",len(context),len(cal),len(test),flush=True)
start=time.monotonic()
model=sdm.models.KumoTabular(task="classification",size=args.size,device="cpu")
estimators=8 if args.size!="large" else 16

def score(rows):
    # Context targets only. No future labels, identifiers, dates or scenarios supplied to model.
    c=pd.DataFrame(context)[features+["target"]]
    q=pd.DataFrame(rows)[features].assign(target=0)
    df=pd.concat([c,q],ignore_index=True)
    table=sdm.TableTensor.from_pandas(df=df,stypes=sdm.infer_stypes(df,overrides={"target":"categorical","group":"categorical"}),device="cpu")
    n=len(c)
    with torch.inference_mode():
        out=model(x_context=table[:n].drop_columns("target"),y_context=table[:n]["target"],x_query=table[n:].drop_columns("target"),num_estimators=estimators,generator=torch.Generator(device="cpu").manual_seed(0))
    frame=out.to_pandas()
    col=next(c for c in frame.columns if str(c)=="1")
    p=list(map(float,frame[col]))
    assert len(p)==len(rows) and all(math.isfinite(x) and 0<=x<=1 for x in p)
    return p

def metrics(rows,alerts):
    y=[r["target"] for r in rows]
    tp=sum(a and b for a,b in zip(y,alerts));fp=sum(not a and b for a,b in zip(y,alerts))
    fn=sum(a and not b for a,b in zip(y,alerts));tn=len(y)-tp-fp-fn
    return {"n":len(y),"tp":tp,"fp":fp,"fn":fn,"tn":tn,"precision":tp/(tp+fp) if tp+fp else None,"recall":tp/(tp+fn) if tp+fn else None,"accuracy":(tp+tn)/len(y)}

cal_p=score(cal)
candidates=[]
for t in range(5,96,5):
    threshold=t/100
    m=metrics(cal,[p>=threshold for p in cal_p])
    candidates.append((threshold,m))
eligible=[(t,m) for t,m in candidates if (m["precision"] or 0)>=.75]
# Select on calibration only. If no threshold meets minimum precision, retain 0.5.
threshold=max(eligible,key=lambda tm:(tm[1]["recall"],tm[1]["precision"],tm[0]))[0] if eligible else .5
test_p=score(test)
m={"kumo_default":metrics(test,[p>=.5 for p in test_p]),"kumo_adjusted":metrics(test,[p>=threshold for p in test_p]),"trend":metrics(test,[r["margin"]+r["delta"]<0 for r in test]),"persistence":metrics(test,[r["margin"]<0 for r in test])}
pos=[p for p,r in zip(test_p,test) if r["target"]];neg=[p for p,r in zip(test_p,test) if not r["target"]]
auc=sum((p>n)+.5*(p==n) for p in pos for n in neg)/(len(pos)*len(neg))
result={"source":"synthetic_only","size":args.size,"sdm":metadata.version("structured-data-models"),"estimators":estimators,"counts":{"context":len(context),"calibration":len(cal),"test":len(test)},"calibration_threshold":threshold,"calibration_precision_gate_met":bool(eligible),"test_metrics":m,"test_auc":auc,"test_brier":sum((p-r["target"])**2 for p,r in zip(test_p,test))/len(test),"elapsed_seconds":round(time.monotonic()-start,3),"probabilities_calibrated":False,"operationally_validated":False}
Path(args.out).write_text(json.dumps(result,indent=2,allow_nan=False),encoding="utf-8")
print(json.dumps(result,indent=2,allow_nan=False),flush=True)
