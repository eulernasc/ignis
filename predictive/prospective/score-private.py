"""Private prospective scorer. Output is a confidential pseudonymized prediction batch, NOT aggregate metrics. Use an authorized offline workstation."""
import argparse, json, os, random, socket, math, time
from pathlib import Path
from datetime import date,timedelta
import re
P=argparse.ArgumentParser()
g=P.add_mutually_exclusive_group(required=True)
g.add_argument("--prepare",action="store_true")
g.add_argument("--self-test",action="store_true")
g.add_argument("--input",type=Path)
P.add_argument("--out",type=Path,default=Path("ignis-previsao-privada.json"))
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

if args.input.resolve()==args.out.resolve() or args.out.exists():raise ValueError("Não sobrescreva arquivos de previsão")
if args.input.stat().st_size>30_000_000:raise ValueError("Arquivo maior que limite")
data=json.loads(args.input.read_text(encoding="utf-8"))
def ident(v):return isinstance(v,str) and re.fullmatch(r"[a-f0-9]{64}",v) is not None
def iso(v):
    d=date.fromisoformat(v)
    if d.isoformat()!=v:raise ValueError("Data inválida")
    return d
def validx(x):return isinstance(x,list) and len(x)==len(FEATURES) and all(type(v) in (int,float) and math.isfinite(v) for v in x)
if set(data)!={"schema","source","batchId","capturedOn","targetStart","targetEnd","leadDays","features","train","calibration","query"} or data["schema"]!="ignis-forecast-input-v1" or data["source"]!="current_snapshot_only" or data["features"]!=FEATURES or not ident(data["batchId"]):raise ValueError("Formato não autorizado")
captured,start,end=(iso(data[k]) for k in ("capturedOn","targetStart","targetEnd"))
lead=(start-captured).days
if type(data["leadDays"]) is not int or data["leadDays"]!=lead or not 1<=lead<=7 or start.weekday()!=0 or end!=start+timedelta(days=6) or date.today()!=captured:raise ValueError("Capture e execute no mesmo dia, antes da semana-alvo")
train,cal,query=(data[k] for k in ("train","calibration","query"))
for rows,minimum in ((train,50),(cal,20)):
    if not isinstance(rows,list) or not minimum<=len(rows)<=100000:raise ValueError("Amostra inválida")
    for r in rows:
        if set(r)!={"cut","available","x","y"} or type(r["cut"]) is not int or type(r["available"]) is not int or not r["cut"]+lead+6<=r["available"]<0 or (captured+timedelta(days=r["cut"]+lead)).weekday()!=0 or type(r["y"]) is not int or r["y"] not in (0,1) or not validx(r["x"]):raise ValueError("Registro inválido")
    if {r["y"] for r in rows}!={0,1}:raise ValueError("Duas classes necessárias")
if max(r["available"] for r in train)>=min(r["cut"] for r in cal):raise ValueError("Corte temporal inválido")
if not isinstance(query,list) or not 1<=len(query)<=100000:raise ValueError("Consulta inválida")
ids=set()
for r in query:
    if set(r)!={"id","x"} or not ident(r["id"]) or r["id"] in ids or not validx(r["x"]):raise ValueError("Consulta duplicada ou inválida")
    ids.add(r["id"])
print("Entrada validada. Carregando modelo CPU...",flush=True)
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
choices={name:(w,*select(cal_scored,w)) for name,w in [("kumo",1),("logistic",0),("hybrid",.5)]}
thresholds={name:t for name,(w,t,gate) in choices.items()}
predicted=[]
tick=time.monotonic()
for i in range(0,len(query),128):
    q=query[i:i+128]
    probs=infer(model,context,q)
    lp=logistic.predict_proba([r["x"] for r in q])[:,1]
    for r,k,l in zip(q,probs,lp):
        l=float(l)
        predicted.append({"id":r["id"],"kumo":k,"logistic":l,"hybrid":(k+l)/2})
    done=len(predicted);elapsed=time.monotonic()-tick
    print(f"Previsão: {done}/{len(query)} ({100*done/len(query):.1f}%) | decorrido {elapsed:.0f}s | estimativa restante {elapsed*(len(query)-done)/done:.0f}s",flush=True)
if date.today()!=captured:raise ValueError("Data mudou durante processamento; não registrar previsão retroativa")
result={"schema":"ignis-forecast-scores-v1","source":"current_snapshot_only","batchId":data["batchId"],"capturedOn":data["capturedOn"],"targetStart":data["targetStart"],"targetEnd":data["targetEnd"],"scoredOn":date.today().isoformat(),"model":"kumo-medium-512-v1","thresholds":thresholds,"calibrationGate":{n:g for n,(w,t,g) in choices.items()},"rows":predicted}
# Exclusive creation prevents silently replacing a forecast. Partial JSON is invalid.
with args.out.open("x",encoding="utf-8") as f:json.dump(result,f,indent=2,allow_nan=False)
print(f"Previsão privada registrada: {len(predicted)} casos. Não envie este arquivo. Tempo: {time.monotonic()-started:.0f}s.",flush=True)
