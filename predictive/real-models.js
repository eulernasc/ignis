/* IGNIS — análise local de fotografia atual. Sem rede, armazenamento ou mutação do estado. */
(function(root){
'use strict';
const DAY=86400000,LIMIT={pesada:90,leve:93,maquinas:95};
function day(v){
 let s=String(v??'').trim(),m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
 if(m)s=m[3]+'-'+m[2]+'-'+m[1];
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;
 const t=Date.parse(s+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t/DAY:null;
}
const norm=v=>String(v??'').trim().toUpperCase();
function group(r){const t=String(r?.tipoIgnis||'').toLowerCase().trim();return ['maquina','trator'].includes(t)?'maquinas':t==='pesada'||t==='leve'?t:'';}
function forklift(r){return /^EMP/i.test(norm(r?.placa))||/empilhadeira|moffett/i.test([r?.tipoIgnis,r?.tipo,r?.modelo,r?.categoria].join(' '));}
function prepare(input,today){
 const now=day(today);if(now===null)throw Error('data inválida');
 const rows=Array.isArray(input.abastecimentos)?input.abastecimentos:[],periods=input.semanas||{};
 const forks=new Set();for(const r of rows.concat(Array.isArray(input.maquinas)?input.maquinas:[]))if(forklift(r))forks.add(norm(r.placa));
 const all=new Map();let rejected=0,ambiguous=0,variable=0,usable=0;
 for(const r of rows){
   const plate=norm(r?.placa);if(!plate||forks.has(plate)){rejected++;continue;}
   const p=periods[r?.periodoId],start=day(p?.dataIni),end=day(p?.dataFim),event=day(r?.data),imported=day(p?.importedAt),g=group(r),op=norm(r.operacao),fuel=norm(r.combustivel);
   if(start===null||end===null||end<start||end>=now){rejected++;continue;}
   const l=Number(r.litros),h=Number(r.horas),m=Number(r.metaIdeal),duration=end-start+1;
   const valid=duration<=31&&event!==null&&event>=start&&event<=end&&imported!==null&&imported>=end&&imported<=now&&!!g&&!!op&&fuel!=='MISTO'&&r.operacaoMista!==true&&[l,h,m].every(x=>Number.isFinite(x)&&x>0);
   const efficiency=valid?100*(g==='maquinas'?m/(l/h):(h/l)/m):null;
   const b={start,end,imported,g,op,fuel,duration,efficiency,activity:h,valid:valid&&Number.isFinite(efficiency)&&efficiency>0};
   if(!all.has(plate))all.set(plate,[]);
   all.get(plate).push(b);
 }
 const cases=[];let missingHistory=0,changed=0,weeklyTargets=0;
 for(const arr of all.values()){
   arr.sort((a,b)=>a.start-b.start||a.end-b.end);
   // Mark every member of an overlapping interval cluster, including invalid records.
   const excluded=new Set();let cluster=[],maxEnd=-Infinity;
   function flush(){if(cluster.length>1)for(const r of cluster)excluded.add(r);cluster=[];}
   for(const r of arr){if(r.start>maxEnd){flush();maxEnd=r.end;}else maxEnd=Math.max(maxEnd,r.end);cluster.push(r);}
   flush();ambiguous+=excluded.size;
   const valid=arr.filter(r=>r.valid&&!excluded.has(r));rejected+=arr.length-valid.length;
   usable+=valid.length;variable+=valid.filter(r=>r.duration!==7).length;
   for(const target of valid){
     if(target.duration!==7)continue;
     weeklyTargets++;
     const cut=target.start-1;
     // Select only by pre-cutoff records and their own categories; no future efficiency.
     const history=valid.filter(r=>r.end<=cut&&r.imported<cut&&r.end>=cut-90);
     const recent=history.at(-1);
     const prior=history.at(-2);
     if(!recent||!prior||cut-recent.end>28||recent.start-prior.end>28||recent.g!==prior.g||recent.op!==prior.op||recent.fuel!==prior.fuel){missingHistory++;continue;}
     // Future changes invalidate the retrospective label, not the choice of input features.
     if(target.g!==recent.g||target.op!==recent.op||target.fuel!==recent.fuel){changed++;continue;}
     const lim=LIMIT[recent.g],margin=recent.efficiency-lim,delta=recent.efficiency-prior.efficiency;
     const x=[margin,delta,prior.efficiency-lim,cut-recent.end,recent.start-prior.end,recent.duration,prior.duration,Math.log1p(recent.activity/recent.duration),recent.g==='pesada'?1:0,recent.g==='leve'?1:0];
     if(!x.every(Number.isFinite)){missingHistory++;continue;}
     const comparable=history.filter(r=>r.g===recent.g&&r.op===recent.op&&r.fuel===recent.fuel);
     const values=comparable.map(r=>r.efficiency-lim),n=values.length;
     const avg=values.reduce((s,v)=>s+v,0)/n;
     const volatility=Math.sqrt(values.reduce((s,v)=>s+(v-avg)**2,0)/n);
     const weighted=comparable.reduce((s,r)=>s+(r.efficiency-lim)*r.duration,0)/comparable.reduce((s,r)=>s+r.duration,0);
     const enriched=x.concat([n,avg,volatility,weighted,values.filter(v=>v<0).length/n,Math.min(...values),Math.max(...values),margin-avg]);
     cases.push({cut,labelAvailable:target.imported,y:target.efficiency<LIMIT[target.g]?1:0,x,enriched,persist:margin<0,trend:margin+delta<0});
   }
 }
 return {cases,counts:{records:rows.length,usable,variable,rejected,ambiguous,weeklyTargets,missingHistory,changed,cases:cases.length}};
}
const sigmoid=x=>1/(1+Math.exp(-Math.max(-40,Math.min(40,x))));
function fit(rows,{balanced=false}={}){
 const d=rows[0].x.length,n=rows.length;
 const mean=Array(d).fill(0),sd=Array(d).fill(0);
 for(const r of rows)r.x.forEach((v,i)=>mean[i]+=v/n);
 for(const r of rows)r.x.forEach((v,i)=>sd[i]+=(v-mean[i])**2/n);
 for(let i=0;i<d;i++)sd[i]=Math.sqrt(sd[i])||1;
 const transform=x=>x.map((v,i)=>Math.max(-8,Math.min(8,(v-mean[i])/sd[i])));
 const positives=rows.filter(r=>r.y===1).length,negatives=n-positives;
 const train=rows.map(r=>({x:transform(r.x),y:r.y,weight:balanced?(r.y?n/(2*positives):n/(2*negatives)):1})),w=Array(d).fill(0);let bias=0;
 for(let step=0;step<220;step++){
   const grad=Array(d).fill(0);let gb=0;
   for(const r of train){let z=bias;for(let i=0;i<d;i++)z+=w[i]*r.x[i];const e=(sigmoid(z)-r.y)*r.weight;gb+=e;for(let i=0;i<d;i++)grad[i]+=e*r.x[i];}
   bias-=.12*gb/n;for(let i=0;i<d;i++)w[i]-=.12*(grad[i]/n+.015*w[i]);
 }
 return x=>{const z=transform(x);return sigmoid(bias+w.reduce((s,v,i)=>s+v*z[i],0));};
}
function metrics(rows,fn){let tp=0,fp=0,tn=0,miss=0;for(const r of rows){if(fn(r)){if(r.y)tp++;else fp++;}else if(r.y)miss++;else tn++;}return {n:rows.length,tp,fp,fn:miss,tn,precision:tp+fp?tp/(tp+fp):null,recall:tp+miss?tp/(tp+miss):null,accuracy:rows.length?(tp+tn)/rows.length:null};}
function chooseThreshold(rows){
 // Exact score cutpoints, grouped ties; avoid an arbitrary 0.5 fallback for rare outcomes.
 const sorted=[...rows].sort((a,b)=>b.score-a.score),positive=rows.filter(r=>r.y).length;
 let tp=0,fp=0,best=null,feasible=null;
 for(let i=0;i<sorted.length;){
   const t=sorted[i].score;let j=i;
   while(j<sorted.length&&sorted[j].score===t){if(sorted[j].y)tp++;else fp++;j++;}
   if(tp+fp>=5&&positive){
     const precision=tp/(tp+fp),recall=tp/positive,f1=2*tp/(positive+tp+fp);
     const candidate={threshold:t,precision,recall,f1};
     if(!best||f1>best.f1||(f1===best.f1&&precision>best.precision))best=candidate;
     if(precision>=.75&&(!feasible||recall>feasible.recall||(recall===feasible.recall&&precision>feasible.precision)))feasible=candidate;
   }
   i=j;
 }
 const chosen=feasible||best;
 return {threshold:chosen?.threshold??.5,gate:!!feasible,calibration:chosen,method:feasible?'precision_gate':best?'f1_fallback':'insufficient'};
}
function ranking(rows){
 const positives=rows.filter(r=>r.y).length,negative=rows.length-positives;
 if(!positives||!negative)return {auc:null,averagePrecision:null};
 const sorted=[...rows].sort((a,b)=>b.score-a.score);
 let tp=0,fp=0,auc=0,ap=0;
 for(let i=0;i<sorted.length;){
   let j=i,p=0,n=0;while(j<sorted.length&&sorted[j].score===sorted[i].score){if(sorted[j].y)p++;else n++;j++;}
   auc+=n*(tp+p/2);tp+=p;fp+=n;ap+=p/positives*(tp/(tp+fp));i=j;
 }
 return {auc:auc/(positives*negative),averagePrecision:ap};
}
function evaluate(input,today){
 const {cases,counts}=prepare(input,today),dates=[...new Set(cases.map(r=>r.cut))].sort((a,b)=>a-b);
 if(dates.length<8)return {counts,status:'insufficient_dates'};
 const calStart=dates[Math.floor(dates.length*.55)],testStart=dates[Math.floor(dates.length*.78)];
 const train=cases.filter(r=>r.cut<calStart&&r.labelAvailable<calStart);
 const cal=cases.filter(r=>r.cut>=calStart&&r.cut<testStart&&r.labelAvailable<testStart);
 const test=cases.filter(r=>r.cut>=testStart);
 const split={train:train.length,calibration:cal.length,test:test.length,excluded:cases.length-train.length-cal.length-test.length,trainEnd:new Date((calStart-1)*DAY).toISOString().slice(0,10),testStart:new Date(testStart*DAY).toISOString().slice(0,10)};
 if([train,cal,test].some((a,i)=>a.length<(i===0?50:20)||new Set(a.map(r=>r.y)).size<2))return {counts,split,status:'insufficient_classes'};
 const model=fit(train),scores=cal.map(r=>({...r,score:model(r.x)})),testScores=test.map(r=>({...r,score:model(r.x)}));
 const weighted=fit(train.map(r=>({...r,x:r.enriched})),{balanced:true});
 const weightedCal=cal.map(r=>({...r,score:weighted(r.enriched)})),weightedTest=test.map(r=>({...r,score:weighted(r.enriched)}));
 const standardChoice=chooseThreshold(scores),weightedChoice=chooseThreshold(weightedCal);
 // Compare the same chronological holdout. Previously inspected holdout is exploratory only.
 const options=[{name:'logistic',choice:standardChoice,rows:testScores},{name:'balanced',choice:weightedChoice,rows:weightedTest}];
 const calCandidates=options.filter(o=>o.choice.gate);
 const pool=calCandidates.length?calCandidates:options;
 const selected=[...pool].sort((a,b)=>calCandidates.length?(b.choice.calibration?.recall??0)-(a.choice.calibration?.recall??0):(b.choice.calibration?.f1??0)-(a.choice.calibration?.f1??0))[0];
 const candidates=[];for(let t=10;t<=90;t+=5){const threshold=t/100,m=metrics(scores,r=>r.score>=threshold);if(m.precision!==null&&m.precision>=.75&&m.tp+m.fp>=5)candidates.push({threshold,m});}
 candidates.sort((a,b)=>(b.m.recall??0)-(a.m.recall??0)||b.m.precision-a.m.precision||b.threshold-a.threshold);
 const threshold=candidates[0]?.threshold??.5;
 return {status:'preliminary',historicallyVerified:false,holdoutPreviouslyInspected:true,counts,split,threshold,calibrationGate:!!candidates.length,development:{prevalence:{train:train.filter(r=>r.y).length/train.length,calibration:cal.filter(r=>r.y).length/cal.length,test:test.filter(r=>r.y).length/test.length},standard:standardChoice,balanced:weightedChoice,selected:selected.name,ranking:{standard:ranking(testScores),balanced:ranking(weightedTest)},metrics:{standard:metrics(testScores,r=>r.score>=standardChoice.threshold),balanced:metrics(weightedTest,r=>r.score>=weightedChoice.threshold),selected:metrics(selected.rows,r=>r.score>=selected.choice.threshold)}},metrics:{persistence:metrics(test,r=>r.persist),trend:metrics(test,r=>r.trend),logisticDefault:metrics(testScores,r=>r.score>=.5),logisticAdjusted:metrics(testScores,r=>r.score>=threshold)}};

}
// Explicitly minimized dataset. Dates become relative day offsets; no names, plates,
// operation, fuel, raw liters, mileage, or activity feature leave the page.
const EXPORT_FEATURES=Object.freeze(['margin','delta','prior_margin','age','gap','duration','prior_duration','heavy','light','history_count','history_mean','history_volatility','history_weighted','history_low_fraction','history_min','history_max','margin_vs_history']);
function privatePackage(input,today){
 const {cases}=prepare(input,today),dates=[...new Set(cases.map(r=>r.cut))].sort((a,b)=>a-b);
 if(dates.length<8)throw Error('Datas insuficientes');
 const origin=dates[0],calStart=dates[Math.floor(dates.length*.55)],testStart=dates[Math.floor(dates.length*.78)];
 const splits={train:cases.filter(r=>r.cut<calStart&&r.labelAvailable<calStart),calibration:cases.filter(r=>r.cut>=calStart&&r.cut<testStart&&r.labelAvailable<testStart),test:cases.filter(r=>r.cut>=testStart)};
 for(const [name,rows] of Object.entries(splits))if(rows.length<(name==='train'?50:20)||new Set(rows.map(r=>r.y)).size<2)throw Error('Amostras insuficientes');
 const pack=rows=>rows.map(r=>({cut:r.cut-origin,available:r.labelAvailable-origin,x:r.enriched.filter((_,i)=>i!==7).map(v=>Math.round(v*1000)/1000),y:r.y}));
 return {schema:'ignis-private-kumo-v1',source:'current_snapshot_only',historicallyVerified:false,holdoutPreviouslyInspected:true,horizon:7,features:[...EXPORT_FEATURES],splits:Object.fromEntries(Object.entries(splits).map(([k,v])=>[k,pack(v)]))};
}
root.ignisBuildPrivateKumoPackage=privatePackage;
root.ignisExportPrivateKumo=function(){
 const out=document.getElementById('predictive-export-status');if(!out)return;
 if(root._authUser?.role!=='adm'||root._dadosCarregados!==true||root._ignisSyncConflict||root._ignisMaintenanceState?.active){out.textContent='Confirme a sincronização e a sessão ADM Master.';return;}
 if(!confirm('Este arquivo contém indicadores derivados de dados corporativos, sem placas ou nomes. Gere somente se autorizado pela empresa e mantenha em dispositivo corporativo aprovado. Não envie ao GitHub, ChatGPT, NVIDIA ou outros serviços. Continuar?'))return;
 try{
   const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const data=privatePackage(state,today);
   const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download='ignis-kumo-privado.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   out.textContent='Pacote local gerado. Contém dados derivados confidenciais: mantenha apenas no ambiente autorizado. Nenhum envio externo foi realizado.';
 }catch(e){out.textContent='Pacote não gerado: amostras insuficientes ou base indisponível.';}
};
root.ignisEvaluateRealModels=evaluate;
})(typeof window==='undefined'?globalThis:window);
