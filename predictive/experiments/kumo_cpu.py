"""Run only the internally generated synthetic benchmark. No API keys or Firebase."""
import json
import math
import pathlib
import subprocess
import sys
import time
import importlib.metadata as metadata

ROOT = pathlib.Path(__file__).resolve().parents[2]
raw = subprocess.check_output(["node", str(ROOT / "predictive/experiments/export-kumo.mjs")], cwd=ROOT)
dataset = json.loads(raw)
assert dataset["source"] == "synthetic" and dataset["horizon"] == 7
assert len(dataset["windows"]) == 2
import pandas as pd
import torch
import sdm

torch.set_num_threads(2)
torch.manual_seed(0)
started = time.monotonic()
model = sdm.models.KumoTabular(task="classification", size="small", device="cpu")

def metrics(actual, alerts):
    tp = sum(a and p for a, p in zip(actual, alerts))
    fp = sum(not a and p for a, p in zip(actual, alerts))
    fn = sum(a and not p for a, p in zip(actual, alerts))
    tn = len(actual) - tp - fp - fn
    return {"n":len(actual),"tp":tp,"fp":fp,"fn":fn,"tn":tn,
            "precision":tp/(tp+fp) if tp+fp else None,
            "recall":tp/(tp+fn) if tp+fn else None,
            "accuracy":(tp+tn)/len(actual)}

rows = []
for w in dataset["windows"]:
    context = pd.DataFrame(w["context"])
    # Dummy targets only to construct the common categorical vocabulary.
    # Real outcomes are never supplied to the model as query inputs.
    query = pd.DataFrame(w["query"]).assign(target=0)
    all_features = pd.concat([context,query],ignore_index=True)
    table = sdm.TableTensor.from_pandas(df=all_features,stypes=sdm.infer_stypes(all_features,overrides={"target":"categorical","group":"categorical"}),device="cpu")
    n = len(context)
    c,q = table[:n],table[n:]
    with torch.inference_mode():
        probs = model(x_context=c.drop_columns("target"),y_context=c["target"],x_query=q.drop_columns("target"),num_estimators=8,generator=torch.Generator(device="cpu").manual_seed(0))
    df = probs.to_pandas()
    col = next((c for c in df.columns if str(c) == "1"),None)
    if col is None:
        raise ValueError("Missing class 1 probability")
    values = [float(p) for p in df[col]]
    if len(values)!=len(w["labels"]) or any(not math.isfinite(p) or p<0 or p>1 for p in values):
        raise ValueError("Invalid probabilities")
    for label,p in zip(w["labels"],values):
        rows.append({**label,"cutoff":w["cutoff"],"probability":p,"kumo":p>=0.5})
actual = [r["target"]=="yes" for r in rows]
assert len(rows)==12 and any(actual) and not all(actual)
result = {"source":"synthetic","model":"NVIDIA Kumo Tabular small","sdm":metadata.version("structured-data-models"),"device":"cpu","threshold":0.5,"calibrated":False,"elapsed_seconds":round(time.monotonic()-started,3),
          "metrics":{m:metrics(actual,[r[m] for r in rows]) for m in ["kumo","trend","persistence"]},
          "brier_kumo":sum((r["probability"]-int(a))**2 for r,a in zip(rows,actual))/len(rows),"rows":rows}
out=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else pathlib.Path("kumo-result.json")
out.write_text(json.dumps(result,indent=2,allow_nan=False),encoding="utf-8")
print(json.dumps(result,indent=2,allow_nan=False))
