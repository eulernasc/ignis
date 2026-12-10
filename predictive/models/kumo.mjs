import {FEATURE_NAMES,HORIZON,shift,contextAt,featuresAt} from './baseline.mjs';
import {reconstruct} from '../pipeline/history.mjs';
import {syntheticSnapshot} from '../pipeline/synthetic-snapshot.mjs';
export const KUMO_ENDPOINT='https://ai.api.nvidia.com/v1/structured-data/nvidia/kumo-tabular/predictions';
export function buildSyntheticRequest(cutoff='2026-10-13'){
  // No caller-provided records. Entire payload is generated internally from fictitious data.
  const history=reconstruct(syntheticSnapshot()),ctx=contextAt(history,cutoff),query=featuresAt(history,cutoff);
  if(!query.length||new Set(ctx.map(r=>r.target)).size!==2)throw new Error('Contexto sintético sem duas classes.');
  if(ctx.some(r=>r.labelAvailableAt>cutoff||shift(r.cutoff,HORIZON)>=cutoff))throw new Error('Vazamento temporal');
  const cols=Object.fromEntries(FEATURE_NAMES.map(k=>[k,k==='group'?{dtype:'string',stype:'categorical'}:{dtype:'float64',stype:'numerical'}]));
  const schema={instance_table:{columns:{row_id:{dtype:'string',stype:'ID'},...cols,target:{dtype:'string',stype:'categorical'}},primary_key:'row_id'},related_tables:{},relationships:[]};
  const table=(rows,isContext)=>({instance_table:{format:'arrays',columns:['row_id',...FEATURE_NAMES,...(isContext?['target']:[])],rows:rows.map((r,i)=>[(isContext?'ctx-':'q-')+i,...FEATURE_NAMES.map(k=>r[k]),...(isContext?[r.target]:[])])},related_tables:{}});
  return {model:'kumo-tabular',task:{kind:'classification',target:{column_name:'target',dtype:'string',classes:['no','yes'],positive_class:'yes'}},schema,context:table(ctx,true),predict:table(query,false),output:{fields:['prediction','probabilities']}};
}
export function parseKumoResponse(body,n){
  if(body?.model!=='kumo-tabular'||!Array.isArray(body.predictions)||body.predictions.length!==n)throw new Error('Resposta Kumo inválida');
  const seen=new Set();
  return body.predictions.map(p=>{
    const i=p.row_index,yes=p.probabilities?.yes,no=p.probabilities?.no;
    if(!Number.isInteger(i)||i<0||i>=n||seen.has(i)||(p.id!=null&&p.id!=='q-'+i)||![yes,no].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1)||Math.abs(yes+no-1)>0.001||!['yes','no'].includes(p.prediction))throw new Error('Probabilidade ou índice inválido');
    seen.add(i);return {rowIndex:i,probability:yes,classification:p.prediction,model:'kumo-tabular',calibrated:false};
  }).sort((a,b)=>a.rowIndex-b.rowIndex);
}
