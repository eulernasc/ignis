"""Cascade comparison. New synthetic seed, independent assets and temporal holdout."""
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
rng=random.Random(619247)
torch.set_num_threads(2)
torch.manual_seed(0)
groups={"pesada":(90,1.65,400),"leve":(93,11.5,130),"maquinas":(95,12,8)}
scenarios=["stable","gradual","shock","recovery","seasonal","variable","sparse","late"]
assets={}
for n in range(144):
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
context=[r for r in dataset(range(0,72),[21,28,35,42,49,56,63]) if r["target"] is not None]
cal=dataset(range(72,108),[84,91,98])
test=dataset(range(108,144),[119,126,133,140,147])
assert max(r["available"] for r in context)<min(r["cut"] for r in cal)
assert max(r["available"] for r in cal)<min(r["cut"] for r in test)
assert not ({r["asset"] for r in context}&{r["asset"] for r in cal})
assert not ({r["asset"] for r in test}&{r["asset"] for r in context+cal})
for split in (context,cal,test):
    assert len(split)>20 and {r["target"] for r in split if r["target"] is not None}=={0,1}

# Fixed model order, separate calibration and test. Each stage receives only
# the cases not yet flagged by the preceding stages. No future labels used.
from sklearn.ensemble import HistGradientBoostingClassifier
start=time.monotonic()
model=sdm.models.KumoTabular(task="classification",size="medium",device="cpu")
c=pd.DataFrame(context)[features+["target"]]
recent=["group","margin","prior_margin","delta","recent_min_margin","recent_max_margin","observations","late_fraction"]
history=["group","margin","history_margin","volatility","activity_ratio","observations","late_fraction"]
numeric=[x for x in features if x!="group"]
pre=ColumnTransformer([("num",StandardScaler(),numeric),("cat",OneHotEncoder(handle_unknown="ignore"),["group"])])
logistic=make_pipeline(pre,LogisticRegression(max_iter=1000,random_state=0,class_weight="balanced"))
logistic.fit(c[features],c["target"])
boost=HistGradientBoostingClassifier(max_iter=100,max_leaf_nodes=9,l2_regularization=2,random_state=0,class_weight="balanced")
boost.fit(c[numeric],c["target"])
stages=["kumo_full","logistic","kumo_history","kumo_recent","boost"]
def scores(rows,stage):
    # Explicit projection: no outcome, asset identifier or future dates in model inputs.
    if not rows:return []
    if stage=="logistic":return list(map(float,logistic.predict_proba(pd.DataFrame(rows)[features])[:,1]))
    if stage=="boost":return list(map(float,boost.predict_proba(pd.DataFrame(rows)[numeric])[:,1]))
    cols={"kumo_full":features,"kumo_history":history,"kumo_recent":recent}[stage]
    result=[None]*len(rows)
    for cut in sorted({r["cut"] for r in rows}):
        ids=[i for i,r in enumerate(rows) if r["cut"]==cut]
        q=pd.DataFrame([rows[i] for i in ids])[cols].assign(target=0)
        df=pd.concat([c[cols+["target"]],q],ignore_index=True)
        table=sdm.TableTensor.from_pandas(df=df,stypes=sdm.infer_stypes(df,overrides={"target":"categorical","group":"categorical"}),device="cpu")
        n=len(c)
        with torch.inference_mode():
            out=model(x_context=table[:n].drop_columns("target"),y_context=table[:n]["target"],x_query=table[n:].drop_columns("target"),num_estimators=8,generator=torch.Generator(device="cpu").manual_seed(0))
        frame=out.to_pandas()
        col=next(x for x in frame.columns if str(x)=="1")
        vals=list(map(float,frame[col]))
        assert len(vals)==len(ids)
        for i,v in zip(ids,vals):result[i]=v
    assert all(v is not None and math.isfinite(v) and 0<=v<=1 for v in result)
    return result
def metrics(rows,flags):
    pairs=[(r["target"],a) for r,a in zip(rows,flags) if r["target"] is not None]
    tp=sum(y and a for y,a in pairs);fp=sum(not y and a for y,a in pairs)
    fn=sum(y and not a for y,a in pairs);tn=len(pairs)-tp-fp-fn
    return {"n":len(pairs),"tp":tp,"fp":fp,"fn":fn,"tn":tn,"precision":tp/(tp+fp) if tp+fp else None,"recall":tp/(tp+fn) if tp+fn else None,"f1":2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0}
def apply(flags,ids,values,t):
    out=flags.copy()
    if t is not None:
        for i,v in zip(ids,values):
            if v>=t:out[i]=True
    return out
def calibrate(rows,policy):
    flags=[False]*len(rows);thresholds=[];trace=[]
    for stage in stages:
        ids=[i for i,f in enumerate(flags) if not f]
        if not ids:thresholds.append(None);continue
        vals=scores([rows[i] for i in ids],stage)
        baseline=metrics(rows,flags)
        candidates=[]
        for t in range(5,100,5):
            proposed=apply(flags,ids,vals,t/100);m=metrics(rows,proposed)
            if m["tp"]<=baseline["tp"] or m["tp"]+m["fp"]<5:continue
            if policy=="precision":
                if (m["precision"] or 0)<.75:continue
                rank=(m["recall"],m["precision"],m["f1"])
            else:
                if m["f1"]<=baseline["f1"]:continue
                rank=(m["f1"],m["precision"],m["recall"])
            candidates.append((rank,t/100,proposed,m))
        if candidates:
            _,t,flags,m=max(candidates,key=lambda x:x[0])
        else:t=None;m=baseline
        thresholds.append(t);trace.append({"stage":stage,"threshold":t,"metrics":m})
    return thresholds,trace
def evaluate(rows,thresholds):
    flags=[False]*len(rows);trace=[]
    for stage,t in zip(stages,thresholds):
        before=flags.copy();ids=[i for i,f in enumerate(flags) if not f]
        if t is not None and ids:
            vals=scores([rows[i] for i in ids],stage)
            flags=apply(flags,ids,vals,t)
        assert all(not a or b for a,b in zip(before,flags))
        trace.append({"stage":stage,"threshold":t,"analyzed":len(ids) if t is not None else 0,"new_alerts":sum(flags)-sum(before),"alerts":sum(flags),"metrics":metrics(rows,flags)})
    return trace
results={}
for policy in ("precision","f1"):
    print("Calibrando",policy,flush=True)
    thresholds,caltrace=calibrate(cal,policy)
    print("Testando",policy,thresholds,flush=True)
    # Thresholds frozen before first scoring of the new test cohort.
    trace=evaluate(test,thresholds)
    results[policy]={"calibration":caltrace,"test":trace,"final":trace[-1]["metrics"],"first":trace[0]["metrics"],"gate_met":(trace[-1]["metrics"]["precision"] or 0)>=.75 and (trace[-1]["metrics"]["recall"] or 0)>=.70}
    assert sum(r["new_alerts"] for r in trace)==trace[-1]["alerts"]
result={"source":"synthetic_only","seed":619247,"assets":144,"counts":{"context":len(context),"calibration":len(cal),"test_scored":len(test),"test_labeled":sum(r["target"] is not None for r in test)},"results":results,"operationally_validated":False,"elapsed_seconds":round(time.monotonic()-start,3)}
Path(args.out).write_text(json.dumps(result,indent=2,allow_nan=False),encoding="utf-8")
print(json.dumps(result,indent=2,allow_nan=False),flush=True)
