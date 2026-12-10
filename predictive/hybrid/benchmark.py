"""Hybrid Kumo + statistical benchmark. Synthetic only; independent assets and temporal holdout."""
import json, math, random, time, argparse
from pathlib import Path
import pandas as pd
import torch
import sdm
from sklearn.linear_model import LogisticRegression
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.pipeline import make_pipeline
from sklearn.metrics import roc_auc_score, brier_score_loss

parser=argparse.ArgumentParser()
parser.add_argument("--out",required=True)
args=parser.parse_args()
rng=random.Random(814723)
torch.set_num_threads(2)
torch.manual_seed(0)
groups={"pesada":(90,1.65,400),"leve":(93,11.5,130),"maquinas":(95,12,8)}
scenarios=["stable","gradual","shock","recovery","seasonal","variable","sparse","late"]
assets={}
for n in range(96):
    group=list(groups)[n%3]
    limit,meta,base=groups[group]
    scenario=scenarios[(n//3)%8]
    center=rng.uniform(89,110)
    phase=rng.randrange(21)
    onset=rng.randrange(30,130)
    rows=[]
    for d in range(168):
        seasonal=math.sin((d+phase)*2*math.pi/21)
        value=center+rng.gauss(0,3)
        if scenario=="gradual": value-=max(0,d-onset)*.25
        if scenario=="shock": value-=18 if (d+phase)%37 in range(24,35) else 0
        if scenario=="recovery": value-=17 if onset<=d<onset+15 else 0
        if scenario=="seasonal": value+=12*seasonal
        if scenario=="variable": value+=rng.gauss(0,7)-5*(seasonal<0)
        if scenario=="sparse" and rng.random()<.40: continue
        if rng.random()<.04: continue
        delay=rng.randrange(1,6) if scenario=="late" else rng.choice([1,1,1,2,3])
        activity=base*rng.uniform(.7,1.3)
        factor=max(40,value)/100
        liters=activity*meta/factor if group=="maquinas" else activity/(meta*factor)
        rows.append((d,d+delay,activity,liters))
    assets[n]=(group,limit,meta,rows)
def summarize(group,meta,rows):
    a=sum(r[2] for r in rows); l=sum(r[3] for r in rows)
    return 100*(meta/(l/a) if group=="maquinas" else a/l/meta)
def dataset(ids,cuts):
    result=[]
    for cut in cuts:
        for id in ids:
            group,limit,meta,rows=assets[id]
            recent=[r for r in rows if cut-7<=r[0]<cut and r[1]<=cut]
            prior=[r for r in rows if cut-14<=r[0]<cut-7 and r[1]<=cut]
            history=[r for r in rows if cut-28<=r[0]<cut and r[1]<=cut]
            if min(len(recent),len(prior))<4: continue
            e=summarize(group,meta,recent); p=summarize(group,meta,prior)
            daily=[summarize(group,meta,[r]) for r in recent]
            # Eligibility is decided before looking at future observations.
            future=[r for r in rows if cut<r[0]<=cut+7 and r[1]<=cut+12]
            target=int(summarize(group,meta,future)<limit) if len(future)>=4 else None
            result.append({"cut":cut,"asset":id,"available":cut+12,"target":target,
                "group":group,"margin":e-limit,"prior_margin":p-limit,"delta":e-p,
                "history_margin":summarize(group,meta,history)-limit,
                "recent_min_margin":min(daily)-limit,"recent_max_margin":max(daily)-limit,
                "volatility":float(pd.Series(daily).std(ddof=0)),
                "activity_ratio":sum(r[2] for r in recent)/sum(r[2] for r in prior),
                "observations":len(recent),"late_fraction":sum(r[1]-r[0]>1 for r in recent)/len(recent)})
    return result
features=["group","margin","prior_margin","delta","history_margin","recent_min_margin","recent_max_margin","volatility","activity_ratio","observations","late_fraction"]
context=[r for r in dataset(range(0,48),[21,28,35,42,49,56,63]) if r["target"] is not None]
cal=dataset(range(48,72),[84,91,98])
test=dataset(range(72,96),[119,126,133,140,147])
assert max(r["available"] for r in context)<min(r["cut"] for r in cal)
assert max(r["available"] for r in cal)<min(r["cut"] for r in test)
assert not ({r["asset"] for r in context}&{r["asset"] for r in cal})
assert not ({r["asset"] for r in test}&{r["asset"] for r in context+cal})
for split in (context,cal,test):
    assert len(split)>20 and {r["target"] for r in split if r["target"] is not None}=={0,1}
start=time.monotonic()
model=sdm.models.KumoTabular(task="classification",size="medium",device="cpu")
c=pd.DataFrame(context)[features+["target"]]
numeric=[x for x in features if x!="group"]
pre=ColumnTransformer([("num",StandardScaler(),numeric),("cat",OneHotEncoder(handle_unknown="ignore"),["group"])])
logistic=make_pipeline(pre,LogisticRegression(max_iter=1000,random_state=0))
logistic.fit(c[features],c["target"])
def sigmoid(x):
    return 1/(1+math.exp(-max(-50,min(50,x))))
def score(rows):
    result=[]
    # Score each cutoff separately; no future query features in earlier batches.
    for cut in sorted({r["cut"] for r in rows}):
        batch=[r for r in rows if r["cut"]==cut]
        q=pd.DataFrame(batch)[features]
        df=pd.concat([c,q.assign(target=0)],ignore_index=True)
        table=sdm.TableTensor.from_pandas(df=df,stypes=sdm.infer_stypes(df,overrides={"target":"categorical","group":"categorical"}),device="cpu")
        n=len(c)
        with torch.inference_mode():
            out=model(x_context=table[:n].drop_columns("target"),y_context=table[:n]["target"],x_query=table[n:].drop_columns("target"),num_estimators=8,generator=torch.Generator(device="cpu").manual_seed(0))
        frame=out.to_pandas()
        col=next(c for c in frame.columns if str(c)=="1")
        p=list(map(float,frame[col]))
        lp=list(map(float,logistic.predict_proba(q)[:,1]))
        assert len(p)==len(batch) and all(math.isfinite(x) and 0<=x<=1 for x in p+lp)
        for r,k,l in zip(batch,p,lp):
            result.append({**r,"kumo":k,"logistic":l,"trend_score":sigmoid(-(r["margin"]+r["delta"])/5)})
    return result
def metrics(rows,alerts):
    pairs=[(r["target"],a) for r,a in zip(rows,alerts) if r["target"] is not None]
    y=[p[0] for p in pairs];pred=[p[1] for p in pairs]
    tp=sum(a and b for a,b in pairs);fp=sum(not a and b for a,b in pairs)
    fn=sum(a and not b for a,b in pairs);tn=len(y)-tp-fp-fn
    precision=tp/(tp+fp) if tp+fp else None
    recall=tp/(tp+fn) if tp+fn else None
    return {"n":len(y),"tp":tp,"fp":fp,"fn":fn,"tn":tn,"precision":precision,"recall":recall,"accuracy":(tp+tn)/len(y),"f1":2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else None}
def blend(r,w):
    return sum(r[k]*v for k,v in zip(["kumo","logistic","trend_score"],w))
def choose(rows,weights):
    candidates=[]
    for w in weights:
        for t in range(10,91,5):
            threshold=t/100
            m=metrics(rows,[blend(r,w)>=threshold for r in rows])
            if m["tp"]+m["fp"]>=5:
                candidates.append((w,threshold,m))
    eligible=[x for x in candidates if (x[2]["precision"] or 0)>=.75]
    pool=eligible or candidates
    assert pool
    selected=max(pool,key=lambda x:((x[2]["recall"] or 0) if eligible else (x[2]["f1"] or 0),x[2]["precision"] or 0,x[2]["f1"] or 0))
    return selected,bool(eligible)
cal_scored=score(cal)
# Predefined candidate grid; tune only on independent calibration cohort.
weights=[(k/4,l/4,(4-k-l)/4) for k in range(1,5) for l in range(5-k) if k<4]
choices={"hybrid":choose(cal_scored,weights),"kumo_adjusted":choose(cal_scored,[(1,0,0)]),"logistic_adjusted":choose(cal_scored,[(0,1,0)])}
test_scored=score(test)
results={}
for name,((w,t,m),gate) in choices.items():
    values=[blend(r,w) for r in test_scored]
    actual=[r["target"] for r in test_scored if r["target"] is not None]
    known=[v for r,v in zip(test_scored,values) if r["target"] is not None]
    results[name]={"weights":{"kumo":w[0],"logistic":w[1],"trend":w[2]},"threshold":t,"calibration_gate":gate,"calibration":m,"test":metrics(test_scored,[v>=t for v in values]),"auc":float(roc_auc_score(actual,known)),"brier_raw_score":float(brier_score_loss(actual,known))}
for name,key in [("kumo_default","kumo"),("logistic_default","logistic"),("trend","trend_score")]:
    results[name]={"test":metrics(test_scored,[r[key]>=.5 for r in test_scored])}
results["persistence"]={"test":metrics(test_scored,[r["margin"]<0 for r in test_scored])}
h=results["hybrid"]["test"]
result={"source":"synthetic_only","model":"Kumo Medium + logistic + trend","assets":96,"days":168,"counts":{"context":len(context),"calibration_scored":len(cal),"calibration_labeled":sum(r["target"] is not None for r in cal),"test_possible":24*5,"test_scored":len(test),"test_labeled":sum(r["target"] is not None for r in test)},"results":results,"synthetic_gate_met":h["precision"] is not None and h["precision"]>=.75 and h["recall"]>=.70,"operationally_validated":False,"elapsed_seconds":round(time.monotonic()-start,3)}
Path(args.out).write_text(json.dumps(result,indent=2,allow_nan=False),encoding="utf-8")
print(json.dumps(result,indent=2,allow_nan=False),flush=True)
