/* ADM-only prospective controls; all private processing local. No storage, fetch or telemetry. */
import {createProspectiveController} from './controller.mjs?v=2026.12.11.4';
const formatDate=v=>v.split('-').reverse().join('/');
const pct=v=>v===null?'N/D':(100*v).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
const MAX=30_000_000;
async function readJSON(file){
 if(!file||file.size<2||file.size>MAX)throw Error('Arquivo ausente ou acima de 30 MB');
 return JSON.parse(await file.text());
}
function download(doc,part){
 const url=URL.createObjectURL(new Blob([part.content],{type:'application/json'}));
 const a=doc.createElement('a');a.href=url;a.download=part.name;doc.body.append(a);
 try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
export function mountProspective(root,{authorized,getInput,today,confirmLocal,save=part=>download(root.ownerDocument,part)}){
 if(!root||!authorized())return null;
 const ctl=createProspectiveController({authorized,getInput,today});
 root.innerHTML=`
 <section aria-label="Validação semanal experimental">
  <h3 style="margin:0 0 8px">Validação semanal de previsões</h3>
  <p style="color:var(--text2);font-size:13px">Modo experimental, exclusivo do ADM Master. Não gera alertas operacionais. Os arquivos são confidenciais: mantenha em pasta corporativa autorizada e não sincronizada. Não envie a serviços externos.</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">
   <button class="btn btn-primary" type="button" data-p="capture">Preparar próxima semana</button>
   <button class="btn btn-secondary" type="button" data-p="forecast" disabled>Salvar entrada do Kumo</button>
   <button class="btn btn-secondary" type="button" data-p="snapshot" disabled>Salvar chave de conciliação</button>
   <button class="btn btn-secondary" type="button" data-p="clear">Limpar captura</button>
  </div>
  <p data-p="capture-status" role="status" style="white-space:pre-line;font-size:13px"></p>
  <p style="font-size:13px">Depois de salvar os dois arquivos, execute a opção 3 do kit Kumo V2 no mesmo dia, com a rede isolada. Guarde os três arquivos localmente. Após importar a semana-alvo, use a conferência abaixo.</p>
  <div style="display:grid;gap:10px;margin:12px 0">
   <label>Chave de conciliação privada <input type="file" accept=".json,application/json" data-p="key"></label>
   <label>Previsão privada gerada pelo Kumo <input type="file" accept=".json,application/json" data-p="scores"></label>
  </div>
  <div style="display:flex;gap:8px;flex-wrap:wrap">
   <button class="btn btn-primary" type="button" data-p="evaluate">Conferir resultados</button>
   <button class="btn btn-secondary" type="button" data-p="metrics" disabled>Salvar métricas agregadas</button>
  </div>
  <div data-p="result" role="status" aria-live="polite" style="white-space:pre-line;font-size:13px;margin-top:12px"></div>
 </section>`;
 const el=k=>root.querySelector('[data-p="'+k+'"]');
 let busy=false,summary=null,metrics=null,version=0;
 const clear=()=>{version++;ctl.clear();summary=null;metrics=null;el('key').value='';el('scores').value='';el('result').textContent='';el('capture-status').textContent='';refresh();};
 function refresh(){
  const allowed=authorized();
  for(const k of ['capture','evaluate','clear'])el(k).disabled=!allowed||busy;
  for(const k of ['forecast','snapshot'])el(k).disabled=!allowed||busy||!summary;
  el('metrics').disabled=!allowed||busy||!metrics;
 }
 function guard(){if(!authorized()){clear();throw Error('Sessão indisponível');}}
 async function run(status,fn){
  if(busy)return;
  busy=true;refresh();const token=++version;
  try{guard();await fn(token);guard();}
  catch{if(token===version)el(status).textContent='Não foi possível concluir. Verifique a sessão, a disponibilidade de histórico, as datas e os arquivos selecionados. Nenhum dado foi enviado.';}
  finally{busy=false;refresh();}
 }
 el('capture').addEventListener('click',()=>run('capture-status',async token=>{
  if(!confirmLocal())return;
  summary=null;ctl.clear();el('capture-status').textContent='Preparando atributos locais...';
  const result=await ctl.capture();
  if(token!==version||!authorized()){ctl.clear();return;}
  summary=result;el('capture-status').textContent='Semana-alvo: '+formatDate(result.targetStart)+' a '+formatDate(result.targetEnd)+'\nEquipamentos elegíveis: '+result.eligible+' | Treino: '+result.train+' | Ajuste: '+result.calibration+'\nSalve os dois arquivos antes de sair.';
 }));
 for(const k of ['forecast','snapshot'])el(k).addEventListener('click',()=>run('capture-status',async()=>{guard();if(confirmLocal())save(ctl.exportPart(k));}));
 el('clear').addEventListener('click',clear);
 for(const k of ['key','scores'])el(k).addEventListener('change',()=>{metrics=null;el('result').textContent='';refresh();});
 el('evaluate').addEventListener('click',()=>run('result',async token=>{
  if(!confirmLocal())return;
  metrics=null;
  const [snapshot,scores]=await Promise.all([readJSON(el('key').files[0]),readJSON(el('scores').files[0])]);
  guard();const result=await ctl.evaluate(snapshot,scores);
  if(token!==version||!authorized())return;
  metrics=result;
  const names={kumo:'Kumo',logistic:'Regressão',hybrid:'Híbrido',persistence:'Persistência',trend:'Tendência'};
  el('result').textContent='Semana: '+formatDate(result.targetStart)+' a '+formatDate(result.targetEnd)+'\nCobertura: '+result.labeled+'/'+result.predicted+' ('+pct(result.coverage)+') | Sem resultado: '+result.missing+' | Contexto alterado: '+result.changed+'\n'+Object.entries(result.metrics).map(([n,m])=>names[n]+': precisão '+pct(m.precision)+' | detecção '+pct(m.recall)+' | acertos '+m.tp+' | falsos alertas '+m.fp+' | não detectados '+m.fn).join('\n')+'\nExperimental: data declarada, sem comprovação independente; não homologado.';
 }));
 el('metrics').addEventListener('click',()=>run('result',async()=>{guard();if(metrics&&confirmLocal())save({name:'ignis-metricas-semanais.json',content:JSON.stringify(metrics,null,2)});}));
 refresh();
 return Object.freeze({clear,refresh});
}
