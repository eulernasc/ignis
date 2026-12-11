"""IGNIS private Kumo benchmark. Keep input on an authorized offline workstation.
Run --prepare BEFORE obtaining the private package, then disconnect network for --input.
The result contains aggregate metrics only. No API calls, no uploads.
"""
import argparse, json, os, random, socket, math, time
from pathlib import Path
P=argparse.ArgumentParser()
g=P.add_mutually_exclusive_group(required=True)
g.add_argument("--prepare",action="store_true")
g.add_argument("--self-test",action="store_true")
g.add_argument("--input",type=Path)
P.add_argument("--out",type=Path,default=Path("ignis-kumo-metricas.json"))
args=P.parse_args()
started=time.monotonic()
os.environ["HF_HUB_DISABLE_TELEMETRY"]="1"
os.environ["HF_HUB_DISABLE_IMPLICIT_TOKEN"]="1"
if not args.prepare:
    os.environ["HF_HUB_OFFLINE"]="1"
    os.environ["TRANSFORMERS_OFFLINE"]="1"
    def deny(*a,**k): raise RuntimeError("Rede bloqueada no processo privado")
    socket.socket.connect=deny
    socket.socket.connect_ex=deny
    socket.create_connection=deny
    socket.getaddrinfo=deny
print('Carregando bibliotecas...',flush=True)
import pandas as pd
import torch
import sdm
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import roc_auc_score,average_precision_score
torch.set_num_threads(2)
torch.manual_seed(0)
FEATURES="margin delta prior_margin age gap duration prior_duration heavy light history_count history_mean history_volatility history_weighted history_low_fraction history_min history_max margin_vs_history".split()
def infer(model,context,query):
    c=pd.DataFrame([r["x"] for r in context],columns=FEATURES).assign(target=[r["y"] for r in context])
    q=pd.DataFrame([r["x"] for r in query],columns=FEATURES).assign(target=0)
    df=pd.concat([c,q],ignore_index=True)
    table=sdm.TableTensor.from_pandas(df=df,stypes=sdm.infer_stypes(df,overrides={"target":"categorical"}),device="cpu")
    n=len(c)
    with torch.inference_mode():
        out=model(x_context=table[:n].drop_columns("target"),y_context=table[:n]["target"],x_query=table[n:].drop_columns("target"),num_estimators=8,generator=torch.Generator(device="cpu").manual_seed(0))
    frame=out.to_pandas()
    col=next(c for c in frame.columns if str(c)=="1")
    result=list(map(float,frame[col]))
    if len(result)!=len(query) or any(not math.isfinite(p) or not 0<=p<=1 for p in result):raise ValueError("Escore inválido")
    return result
if args.prepare or args.self_test:
    model=sdm.models.KumoTabular(task="classification",size="medium",device="cpu")
    fake=[{"x":[float(i%5+j/10) for j in range(17)],"y":i%2} for i in range(20)]
    infer(model,fake,fake[:2])
    print("Teste fictício concluído. Ambiente local disponível.")
    raise SystemExit(0)
if args.input.resolve()==args.out.resolve():raise ValueError("Saída não pode sobrescrever a entrada")
if args.input.stat().st_size>30_000_000:raise ValueError("Arquivo maior que limite")
data=json.loads(args.input.read_text(encoding="utf-8"))
if set(data)!={"schema","source","historicallyVerified","holdoutPreviouslyInspected","horizon","features","splits"} or data["schema"]!="ignis-private-kumo-v1" or data["features"]!=FEATURES or data["source"]!="current_snapshot_only" or data["historicallyVerified"] is not False or data["holdoutPreviouslyInspected"] is not True or data["horizon"]!=7:raise ValueError("Formato não autorizado")
if set(data["splits"])!={"train","calibration","test"}:raise ValueError("Divisões inválidas")
train,cal,test=(data["splits"][k] for k in ("train","calibration","test"))
for rows in (train,cal,test):
    if not 20<=len(rows)<=100000:raise ValueError("Amostra inválida")
    for r in rows:
        if set(r)!={"cut","available","x","y"} or type(r["cut"]) is not int or type(r["available"]) is not int or r["available"]<r["cut"]+7 or type(r["y"]) is not int or r["y"] not in (0,1) or len(r["x"])!=len(FEATURES) or any(type(v) not in (int,float) or not math.isfinite(v) for v in r["x"]):raise ValueError("Registro inválido")
    if {r["y"] for r in rows}!={0,1}:raise ValueError("Duas classes necessárias")
if max(r["available"] for r in train)>=min(r["cut"] for r in cal) or max(r["available"] for r in cal)>=min(r["cut"] for r in test):raise ValueError("Corte temporal inválido")
print('Entrada validada. Carregando modelo CPU...',flush=True)
# Limit context deterministically to 512 examples, preserving class proportions approximately.
context=random.Random(401).sample(train,min(512,len(train)))
if {r["y"] for r in context}!={0,1}:raise ValueError("Contexto insuficiente")
model=sdm.models.KumoTabular(task="classification",size="medium",device="cpu")
logistic=make_pipeline(StandardScaler(),LogisticRegression(class_weight="balanced",C=1,max_iter=1000,random_state=0))
logistic.fit([r["x"] for r in train],[r["y"] for r in train])
def score(rows,stage):
    result=[]
    tick=time.monotonic()
    print(f'{stage}: 0/{len(rows)}',flush=True)
    for cut in sorted({r["cut"] for r in rows}):
        batch=[r for r in rows if r["cut"]==cut]
        for i in range(0,len(batch),128):
            q=batch[i:i+128]
            probs=infer(model,context,q)
            lp=logistic.predict_proba([r["x"] for r in q])[:,1]
            result.extend((r["y"],k,float(l),r["x"][0]<0,r["x"][0]+r["x"][1]<0,cut) for r,k,l in zip(q,probs,lp))
            done=len(result);elapsed=time.monotonic()-tick
            print(f"{stage}: {done}/{len(rows)} ({100*done/len(rows):.1f}%) | decorrido {elapsed:.0f}s | estimativa restante {elapsed*(len(rows)-done)/done:.0f}s",flush=True)
    return result
def metrics(rows,alerts):
    tp=sum(r[0] and a for r,a in zip(rows,alerts));fp=sum(not r[0] and a for r,a in zip(rows,alerts));fn=sum(r[0] and not a for r,a in zip(rows,alerts));tn=len(rows)-tp-fp-fn
    return {"n":len(rows),"tp":tp,"fp":fp,"fn":fn,"tn":tn,"precision":tp/(tp+fp) if tp+fp else None,"recall":tp/(tp+fn) if tp+fn else None,"f1":2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0}
def blend(row,w):return w*row[1]+(1-w)*row[2]
def select(rows,w):
    opts=[]
    ordered=sorted(((blend(r,w),r[0]) for r in rows),reverse=True)
    positives=sum(r[0] for r in rows)
    tp=fp=i=0
    while i<len(ordered):
        threshold=ordered[i][0]
        while i<len(ordered) and ordered[i][0]==threshold:
            tp+=ordered[i][1];fp+=1-ordered[i][1];i+=1
        if tp+fp>=5:
            opts.append((threshold,{"tp":tp,"fp":fp,"precision":tp/(tp+fp),"recall":tp/positives if positives else None,"f1":2*tp/(tp+fp+positives)}))
    eligible=[x for x in opts if (x[1]["precision"] or 0)>=.75]
    chosen=max(eligible or opts,key=lambda x:((x[1]["recall"] or 0) if eligible else x[1]["f1"],x[1]["precision"] or 0))
    return chosen[0],bool(eligible)
cal_scored=score(cal,'Ajuste')
print('Selecionando limiares somente no ajuste...',flush=True)
choices={name:(w,*select(cal_scored,w)) for name,w in [("kumo",1),("logistic",0),("hybrid",.5)]}
test_scored=score(test,'Teste')
print('Consolidando métricas...',flush=True)
results={}
for name,(w,t,gate) in choices.items():
    p=[blend(r,w) for r in test_scored]; y=[r[0] for r in test_scored]
    results[name]={"threshold":t,"calibration_gate":gate,"metrics":metrics(test_scored,[v>=t for v in p]),"auc":float(roc_auc_score(y,p)),"average_precision":float(average_precision_score(y,p))}
results["persistence"]={"metrics":metrics(test_scored,[r[3] for r in test_scored])}
results["trend"]={"metrics":metrics(test_scored,[r[4] for r in test_scored])}
# Fixed budget fractions specified in advance; descriptive evaluation, not model selection.
# Tied scores share priority; stable index breaks ties only for fixed-size workload.
def budget_metrics(rows,w,fraction):
    by_cut={}
    for i,r in enumerate(rows):by_cut.setdefault(r[5],[]).append(i)
    alerts=[False]*len(rows)
    for indices in by_cut.values():
        count=math.ceil(len(indices)*fraction)
        for i in sorted(indices,key=lambda i:(-blend(rows[i],w),i))[:count]:alerts[i]=True
    return {**metrics(rows,alerts),"alerts":sum(alerts),"alert_fraction":sum(alerts)/len(rows)}
budget={name:{str(p):budget_metrics(test_scored,w,p/100) for p in (5,10,20,30)} for name,w in (("kumo",1),("logistic",0),("hybrid",.5))}
result={"source":"private_derived_snapshot","operationally_validated":False,"holdout_previously_inspected":True,"context_count":len(context),"train_count":len(train),"calibration_count":len(cal),"test_count":len(test),"results":results}
result["weekly_alert_budget_exploratory"]=budget
result["elapsed_seconds"]=round(time.monotonic()-started,2)
# Atomic final output; no intermediate confidential records persisted.
tmp=args.out.with_name(args.out.name+".tmp")
if tmp.resolve()==args.input.resolve():raise ValueError("Saída temporária coincide com entrada")
with tmp.open("x",encoding="utf-8") as f:json.dump(result,f,indent=2,allow_nan=False)
os.replace(tmp,args.out)
print(json.dumps(result,indent=2,allow_nan=False))
