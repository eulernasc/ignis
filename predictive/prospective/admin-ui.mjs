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
 <section class="ignis-pred-workspace" aria-label="Validação semanal experimental">
  <div class="kpi-grid ignis-pred-kpis" aria-label="Indicadores da captura">
   <div class="kpi-card"><div class="kpi-label">Equipamentos elegíveis</div><div class="kpi-value" data-p="eligible">N/D</div><div class="page-sub">Histórico disponível para previsão</div></div>
   <div class="kpi-card"><div class="kpi-label">Registros de treino</div><div class="kpi-value" data-p="train">N/D</div><div class="page-sub">Base de treinamento</div></div>
   <div class="kpi-card"><div class="kpi-label">Registros de ajuste</div><div class="kpi-value" data-p="calibration">N/D</div><div class="page-sub">Base de calibração</div></div>
   <div class="kpi-card"><div class="kpi-label">Cobertura validada</div><div class="kpi-value" data-p="coverage">N/D</div><div class="page-sub">Após conferência da semana</div></div>
  </div>
  <div class="chart-card ignis-pred-section">
   <div class="ignis-pred-section-head"><div><h3 class="chart-title">Previsão da próxima semana</h3><p class="page-sub">Prepare a base e exporte os arquivos para o processamento privado.</p></div><span class="ignis-pred-step">01</span></div>
   <div class="ignis-pred-actions">
    <button class="btn btn-primary" type="button" data-p="capture">Preparar próxima semana</button>
    <button class="btn btn-secondary" type="button" data-p="clear">Limpar captura</button>
   </div>
   <p class="ignis-pred-status" data-p="capture-status" role="status"></p>
   <div class="ignis-pred-actions">
    <button class="btn btn-secondary" type="button" data-p="forecast" disabled>Salvar entrada do Kumo</button>
    <button class="btn btn-secondary" type="button" data-p="snapshot" disabled>Salvar chave de conciliação</button>
   </div>
   <details class="ignis-pred-help"><summary>Como executar o processamento privado</summary><p>Depois de salvar os dois arquivos, execute a opção 3 do kit Kumo V2 no mesmo dia, com a rede isolada. Guarde os três arquivos localmente. Após importar a semana-alvo, use a conferência abaixo.</p><p>Arquivos confidenciais: mantenha em pasta corporativa autorizada e não sincronizada. Não envie a serviços externos.</p></details>
  </div>
  <div class="chart-card ignis-pred-section">
   <div class="ignis-pred-section-head"><div><h3 class="chart-title">Conferência dos resultados</h3><p class="page-sub">Compare a previsão com a eficiência registrada na semana-alvo.</p></div><span class="ignis-pred-step">02</span></div>
   <div class="ignis-pred-files">
    <div class="ignis-pred-file"><span id="ignis-pred-label-key">Chave de conciliação privada</span><div class="ignis-pred-file-shell"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-7m-3 3 3-3 3 3"/></svg><span class="ignis-pred-file-name" data-p="key-name" aria-live="polite">Nenhum arquivo selecionado</span><button type="button" class="btn btn-secondary ignis-pred-file-button" data-p="key-pick" aria-describedby="ignis-pred-label-key">Selecionar JSON</button><input hidden type="file" accept=".json,application/json" data-p="key" aria-labelledby="ignis-pred-label-key"></div></div>
    <div class="ignis-pred-file"><span id="ignis-pred-label-scores">Previsão privada gerada pelo Kumo</span><div class="ignis-pred-file-shell"><svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-7m-3 3 3-3 3 3"/></svg><span class="ignis-pred-file-name" data-p="scores-name" aria-live="polite">Nenhum arquivo selecionado</span><button type="button" class="btn btn-secondary ignis-pred-file-button" data-p="scores-pick" aria-describedby="ignis-pred-label-scores">Selecionar JSON</button><input hidden type="file" accept=".json,application/json" data-p="scores" aria-labelledby="ignis-pred-label-scores"></div></div>
   </div>
   <div class="ignis-pred-actions">
    <button class="btn btn-primary" type="button" data-p="evaluate">Conferir resultados</button>
    <button class="btn btn-secondary" type="button" data-p="metrics" disabled>Salvar métricas agregadas</button>
   </div>
   <div data-p="result" role="status" aria-live="polite" class="ignis-pred-status"></div>
  </div>
  <div class="chart-card ignis-pred-section">
   <h3 class="chart-title">Riscos e veículos prioritários</h3>
   <div class="ignis-pred-empty"><strong>Previsões operacionais ainda não homologadas</strong><p class="page-sub">A classificação de risco por veículo ficará disponível após a validação do modelo. Nesta etapa, somente as métricas agregadas de conferência são exibidas.</p></div>
  </div>
 </section>`;
 const el=k=>root.querySelector('[data-p="'+k+'"]');
 let busy=false,summary=null,metrics=null,version=0;
 const clear=()=>{version++;ctl.clear();summary=null;metrics=null;el('key').value='';el('scores').value='';el('result').textContent='';el('capture-status').textContent='';refresh();};
 function refresh(){
  const allowed=authorized();
  for(const k of ['capture','evaluate','clear'])el(k).disabled=!allowed||busy;
  for(const k of ['forecast','snapshot'])el(k).disabled=!allowed||busy||!summary;
  el('metrics').disabled=!allowed||busy||!metrics;
  for(const k of ['key','scores']){
   el(k).disabled=!allowed||busy;
   el(k+'-pick').disabled=!allowed||busy;
   const name=el(k).files?.[0]?.name;
   el(k+'-name').textContent=name||'Nenhum arquivo selecionado';
   el(k+'-name').title=name||'';
   el(k+'-name').classList.toggle('has-file',!!name);
  }
  const count=v=>allowed&&Number.isFinite(v)?v.toLocaleString('pt-BR'):'N/D';
  el('eligible').textContent=count(summary?.eligible);
  el('train').textContent=count(summary?.train);
  el('calibration').textContent=count(summary?.calibration);
  el('coverage').textContent=allowed&&metrics?pct(metrics.coverage):'N/D';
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
 for(const k of ['key','scores'])el(k+'-pick').addEventListener('click',()=>{if(authorized()&&!busy)el(k).click();});
 for(const k of ['key','scores'])el(k).addEventListener('change',()=>{metrics=null;el('result').textContent='';refresh();});
 el('evaluate').addEventListener('click',()=>run('result',async token=>{
  if(!confirmLocal())return;
  metrics=null;
  const [snapshot,scores]=await Promise.all([readJSON(el('key').files[0]),readJSON(el('scores').files[0])]);
  guard();const result=await ctl.evaluate(snapshot,scores);
  if(token!==version||!authorized())return;
  metrics=result;
  const names={kumo:'Kumo',logistic:'Regressão',hybrid:'Híbrido',persistence:'Persistência',trend:'Tendência'};
  const doc=root.ownerDocument, out=el('result');
  out.replaceChildren();
  const line=doc.createElement('p');
  line.textContent='Semana: '+formatDate(result.targetStart)+' a '+formatDate(result.targetEnd)+' | Cobertura: '+result.labeled+'/'+result.predicted+' ('+pct(result.coverage)+') | Sem resultado: '+result.missing+' | Contexto alterado: '+result.changed;
  const wrap=doc.createElement('div');wrap.className='ignis-pred-table-wrap';
  const table=doc.createElement('table');table.className='ignis-pred-table';table.setAttribute('aria-label','Métricas por modelo');
  const head=table.createTHead().insertRow();
  for(const label of ['Modelo','Precisão','Detecção','Acertos','Falsos alertas','Não detectados']){const th=doc.createElement('th');th.scope='col';th.textContent=label;head.append(th);}
  const body=table.createTBody();
  for(const [n,m] of Object.entries(result.metrics)){const row=body.insertRow();for(const value of [names[n]||n,pct(m.precision),pct(m.recall),m.tp,m.fp,m.fn])row.insertCell().textContent=String(value);}
  wrap.append(table);
  const note=doc.createElement('p');note.className='page-sub';note.textContent='Experimental: data declarada, sem comprovação independente; não homologado.';
  out.append(line,wrap,note);
 }));
 el('metrics').addEventListener('click',()=>run('result',async()=>{guard();if(metrics&&confirmLocal())save({name:'ignis-metricas-semanais.json',content:JSON.stringify(metrics,null,2)});}));
 refresh();
 return Object.freeze({clear,refresh});
}
