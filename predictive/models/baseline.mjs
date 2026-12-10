import {LIMITS,summarize} from '../lab-core.mjs';
import {reconstruct,prepare} from '../pipeline/history.mjs';
import {syntheticSnapshot} from '../pipeline/synthetic-snapshot.mjs';
export const HORIZON=7;
export const FEATURE_NAMES=Object.freeze(['group','limit','efficiency7','efficiencyPrior7','delta7','activity7','liters7','observations7']);
export function shift(date,days){return new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);}
function range(rows,start,end){return rows.filter(r=>r.date>=start&&r.date<=end);}
function summaries(rows,start,end){return new Map(summarize(range(rows,start,end)).map(r=>[r.id,r]));}
export function featuresAt(history,cutoff){
  const rows=prepare(history,cutoff).accepted;
  // Fixture has one-day ingestion delay. Use two closed seven-day windows ending D-1.
  const current=summaries(rows,shift(cutoff,-7),shift(cutoff,-1));
  const prior=summaries(rows,shift(cutoff,-14),shift(cutoff,-8));
  return [...current.values()].filter(a=>a.count>=5&&prior.get(a.id)?.count>=5&&prior.get(a.id).group===a.group).map(a=>{
    const p=prior.get(a.id);
    return {id:a.id,cutoff,group:a.group,limit:LIMITS[a.group],efficiency7:a.efficiency,efficiencyPrior7:p.efficiency,delta7:a.efficiency-p.efficiency,activity7:a.activity,liters7:a.liters,observations7:a.count};
  }).sort((a,b)=>a.id.localeCompare(b.id));
}
export function labelAt(history,feature,asOf){
  const end=shift(feature.cutoff,HORIZON);
  if(asOf<shift(end,1))return null;
  const rows=prepare(history,asOf).accepted;
  const a=summaries(rows,shift(feature.cutoff,1),end).get(feature.id);
  if(!a||a.count<5||a.group!==feature.group)return null;
  return {actual:a.efficiency,target:a.efficiency<feature.limit?'yes':'no',labelAvailableAt:shift(end,1)};
}
export function baseline(f,method='trend'){
  if(!['trend','persistence'].includes(method))throw new Error('Modelo desconhecido');
  const predicted=Math.max(0,f.efficiency7+(method==='trend'?f.delta7:0));
  return {id:f.id,model:method,cutoff:f.cutoff,horizon:HORIZON,predicted,alert:predicted<f.limit,probability:null};
}
export function contextAt(history,cutoff){
  const result=[];
  // Nonoverlapping labels by cutoff (seven days), only known at scoring time.
  for(let date='2026-09-15';shift(date,HORIZON+1)<=cutoff;date=shift(date,7)){
    for(const f of featuresAt(history,date)){
      const l=labelAt(history,f,cutoff);if(l)result.push({...f,...l});
    }
  }
  return result;
}
export function scoreMetrics(pairs){
  let tp=0,fp=0,fn=0,tn=0,absolute=0;
  for(const p of pairs){
    if(p.alert&&p.target==='yes')tp++;else if(p.alert)fp++;else if(p.target==='yes')fn++;else tn++;
    absolute+=Math.abs(p.predicted-p.actual);
  }
  return {n:pairs.length,tp,fp,fn,tn,precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null,mae:pairs.length?absolute/pairs.length:null};
}
export function backtest(history,cutoffs=['2026-09-28','2026-10-05'],asOf='2026-10-13'){
  const all={trend:[],persistence:[]};
  for(const cutoff of cutoffs){
    for(const f of featuresAt(history,cutoff)){
      const l=labelAt(history,f,asOf);if(!l)continue;
      for(const method of Object.keys(all))all[method].push({...baseline(f,method),...l});
    }
  }
  return Object.fromEntries(Object.entries(all).map(([k,pairs])=>[k,{pairs,metrics:scoreMetrics(pairs)}]));
}
export function demoForecast(){
  const history=reconstruct(syntheticSnapshot());
  const cutoff='2026-10-13';
  return {cutoff,rows:featuresAt(history,cutoff).map(f=>({...f,...baseline(f)})).sort((a,b)=>a.predicted-a.limit-(b.predicted-b.limit)),evaluation:backtest(history)};
}
