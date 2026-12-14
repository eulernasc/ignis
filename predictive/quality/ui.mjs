import {extract,audit,findHeaderRow} from './meters.mjs?v=quality2';
const LABELS={NEGATIVE:'Leitura negativa',REGRESSION:'Medidor regressivo',IMPOSSIBLE_HOURS:'Horas fisicamente incompatíveis',HIGH_DISTANCE:'Distância acima do limite',REPEATED:'Leitura repetida',AMBIGUOUS_ORDER:'Leituras incompatíveis sem ordem confirmada',AMBIGUOUS_CHANGE:'Variação ambígua'};
const num=v=>v==null?'—':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:2});
const LIMIT_BYTES=30_000_000,LIMIT_ROWS=250_000,LIMIT_FILES=20,PAGE=40;
export function mountQuality(root,{authorized,categoryFor=()=>''}){
 if(!root||!authorized())return null;
 const doc=root.ownerDocument;
 root.innerHTML=`<div class="chart-card ignis-pred-section"><div class="ignis-pred-section-head"><div><h3 class="chart-title">Integridade de horímetros e odômetros</h3><p class="page-sub">Auditoria local de leituras acumuladas em relatórios de abastecimento. Nenhuma alteração na base ou nas previsões existentes.</p></div></div>
 <div class="ignis-pred-notice">Selecione relatórios originais de períodos consecutivos, inclusive meses diferentes. A base atual não preserva todas as leituras absolutas. O resultado depende dos arquivos selecionados.</div>
 <div class="ignis-pred-file"><span>Relatórios originais (.xlsx ou .xls)</span><div class="ignis-pred-file-shell"><span class="ignis-pred-file-name" data-q="fileNames">Nenhum arquivo selecionado</span><button type="button" class="btn btn-secondary ignis-pred-file-button" data-q="pick">Selecionar arquivos</button><input type="file" hidden multiple accept=".xlsx,.xls" data-q="files" aria-label="Relatórios originais"></div></div>
 <div class="ignis-pred-files" style="margin-top:12px"><label class="ignis-pred-file"><span>Limite de triagem frota pesada (km/h)</span><input type="number" min="1" max="300" value="120" class="form-input" data-q="heavy"></label><label class="ignis-pred-file"><span>Limite de triagem frota leve (km/h)</span><input type="number" min="1" max="300" value="160" class="form-input" data-q="light"></label></div>
 <p class="page-sub">Valores iniciais conservadores de triagem, ajustáveis. Horímetro: tempo máximo do intervalo + margem de 1 hora. Para datas sem horário, considera-se o intervalo máximo possível. Nenhum alerta confirma erro ou culpa.</p>
 <div class="ignis-pred-actions"><button type="button" class="btn btn-primary" data-q="run">Analisar leituras</button><button type="button" class="btn btn-secondary" data-q="clear">Limpar análise</button></div>
 <p class="ignis-pred-status" data-q="status" role="status" aria-live="polite"></p>
 <div data-q="results" hidden>
 <div class="kpi-grid ignis-pred-kpis"><div class="kpi-card"><div class="kpi-label">Leituras únicas</div><div class="kpi-value" data-q="unique">0</div></div><div class="kpi-card"><div class="kpi-label">Equipamentos</div><div class="kpi-value" data-q="equipment">0</div></div><div class="kpi-card"><div class="kpi-label">Críticos</div><div class="kpi-value" data-q="critical">0</div></div><div class="kpi-card"><div class="kpi-label">Revisões</div><div class="kpi-value" data-q="review">0</div></div></div>
 <div class="ignis-pred-actions"><input class="filter-input" type="search" placeholder="Buscar placa ou operação" data-q="search" aria-label="Buscar placa ou operação"><select class="filter-select" data-q="severity" aria-label="Gravidade"><option value="">Todas as gravidades</option><option value="critical">Críticos</option><option value="review">Revisões</option></select><select class="filter-select" data-q="type" aria-label="Medidor"><option value="">Todos os medidores</option><option value="h">Horímetro</option><option value="km">Odômetro</option></select></div>
 <div class="ignis-pred-table-wrap"><table class="ignis-pred-table" aria-label="Inconsistências de medidores"><thead><tr><th>Placa / operação</th><th>Medidor</th><th>Anterior</th><th>Atual</th><th>Variação</th><th>Limite</th><th>Ocorrência</th><th>Revisão</th></tr></thead><tbody data-q="body"></tbody></table></div>
 <div class="ignis-pred-actions"><button type="button" class="btn btn-secondary" data-q="prev">Anterior</button><span class="page-sub" data-q="page"></span><button type="button" class="btn btn-secondary" data-q="next">Próxima</button></div>
 <p class="page-sub">As justificativas ficam somente nesta sessão; não corrigem os registros. Limpar ou sair da aba descarta a análise.</p></div></div>`;
 const el=k=>root.querySelector('[data-q="'+k+'"]');
 let alive=true, busy=false, generation=0, page=0, report=null, reviews=new Map();
 const show=(k,v)=>{el(k).textContent=v;};
 function enabled(){
  const allowed=alive&&authorized();
  for(const k of ['pick','files','heavy','light','run','clear'])el(k).disabled=!allowed||busy;
 }
 function clear(){
  generation++;report=null;reviews.clear();page=0;el('files').value='';show('fileNames','Nenhum arquivo selecionado');show('status','');el('results').hidden=true;el('body').replaceChildren();enabled();
 }
 function render(){
  if(!alive||!authorized()||!report)return;
  const q=el('search').value.trim().toUpperCase(),sev=el('severity').value,unit=el('type').value;
  const rows=report.issues.map((r,i)=>({r,i})).filter(({r})=>(!q||(r.plate+' '+r.operation).toUpperCase().includes(q))&&(!sev||r.severity===sev)&&(!unit||r.unit===unit));
  const pages=Math.max(1,Math.ceil(rows.length/PAGE));page=Math.min(page,pages-1);
  const body=el('body');body.replaceChildren();
  if(!rows.length){const tr=body.insertRow(),td=tr.insertCell();td.colSpan=8;td.textContent='Nenhuma ocorrência encontrada para os filtros selecionados.';}
  for(const {r,i} of rows.slice(page*PAGE,(page+1)*PAGE)){
   const tr=body.insertRow();
   const values=[r.plate+(r.operation?' · '+r.operation:''),r.unit==='h'?'Horímetro':'Odômetro',num(r.previous)+(r.previousDate?' · '+r.previousDate:''),num(r.current)+' · '+r.currentDate,num(r.delta),num(r.max),LABELS[r.code]||r.code];
   values.forEach((v,j)=>{const td=tr.insertCell();td.textContent=v;if(j===6){td.style.color=r.severity==='critical'?'var(--red)':'var(--text2)';td.title=r.note||'';}});
   const cell=tr.insertCell(),btn=doc.createElement('button');btn.type='button';btn.className='btn btn-secondary btn-sm';btn.textContent=reviews.has(i)?'Revisado':'Revisar';
   btn.addEventListener('click',()=>{
    if(!alive||!authorized())return;
    const note=globalThis.prompt((LABELS[r.code]||r.code)+' — '+(r.note||'Conferir leitura original.')+'\nAnterior: '+r.previousSource+'\nAtual: '+r.currentSource+'\nJustificativa (somente nesta sessão):',reviews.get(i)||'');
    if(note===null)return;
    const clean=note.trim().slice(0,500);
    if(clean)reviews.set(i,clean);else reviews.delete(i);
    render();
   });cell.append(btn);
  }
  show('page',rows.length+' ocorrências · página '+(page+1)+' de '+pages);el('prev').disabled=page===0;el('next').disabled=page>=pages-1;
 }
 el('pick').addEventListener('click',()=>{if(alive&&authorized()&&!busy)el('files').click();});
 el('files').addEventListener('change',()=>{report=null;reviews.clear();el('results').hidden=true;el('body').replaceChildren();show('status','');show('fileNames',Array.from(el('files').files).map(f=>f.name).join(' · ')||'Nenhum arquivo selecionado');});
 el('clear').addEventListener('click',clear);
 for(const k of ['search','severity','type'])el(k).addEventListener(k==='search'?'input':'change',()=>{page=0;render();});
 el('prev').addEventListener('click',()=>{page=Math.max(0,page-1);render();});
 el('next').addEventListener('click',()=>{page++;render();});
 el('run').addEventListener('click',async()=>{
  if(!alive||!authorized()||busy)return;
  const files=Array.from(el('files').files),heavy=Number(el('heavy').value),light=Number(el('light').value);
  if(!files.length||files.length>LIMIT_FILES||files.reduce((n,f)=>n+f.size,0)>LIMIT_BYTES||files.some(f=>!(/\.xlsx?$/i.test(f.name)))){show('status','Selecione até 20 relatórios XLS/XLSX, com total de até 30 MB.');return;}
  if(![heavy,light].every(n=>Number.isFinite(n)&&n>=1&&n<=300)){show('status','Informe limites entre 1 e 300 km/h.');return;}
  if(!globalThis.XLSX){show('status','Leitor de planilhas indisponível. Reabra o IGNIS após o carregamento.');return;}
  if(!globalThis.confirm('Confirma autorização corporativa para analisar estes relatórios localmente, sem enviar os dados?'))return;
  const token=++generation;busy=true;report=null;reviews.clear();el('results').hidden=true;el('body').replaceChildren();enabled();
  const readings=[],totals={rows:0,withoutPlate:0,invalidDate:0,withoutReading:0,unknownUnit:0,excluded:0,unsupportedSheet:0};let allRows=0;
  try{
   for(const file of files){
    show('status','Lendo '+file.name+'...');
    const bytes=await file.arrayBuffer();
    if(!alive||!authorized()||token!==generation)return;
    const wb=globalThis.XLSX.read(bytes,{type:'array',cellDates:false});
    const date1904=!!wb.Workbook?.WBProps?.date1904;
    for(const sheet of wb.SheetNames){
     const ws=wb.Sheets[sheet];if(!ws['!ref'])continue;
     const range=globalThis.XLSX.utils.decode_range(ws['!ref']);allRows+=range.e.r-range.s.r+1;
     if(allRows>LIMIT_ROWS)throw Error('limit');
     const preview=globalThis.XLSX.utils.sheet_to_json(ws,{header:1,defval:'',raw:true,blankrows:true,range:{s:range.s,e:{r:Math.min(range.e.r,range.s.r+59),c:range.e.c}}});
     const headerIndex=findHeaderRow(preview);
     if(headerIndex<0){totals.unsupportedSheet++;continue;}
     const headerRow=range.s.r+headerIndex;
     const rows=globalThis.XLSX.utils.sheet_to_json(ws,{defval:'',raw:true,range:headerRow,blankrows:false});
     const data=extract(rows,{source:file.name+' / '+sheet,date1904,categoryFor,headerRow});
     readings.push(...data.readings);
     for(const k of Object.keys(totals))totals[k]+=data.stats[k];
    }
   }
   if(!alive||!authorized()||token!==generation)return;
   if(!readings.length){show('status','Nenhuma leitura absoluta reconhecida. Confira as colunas Placa, Data, Horímetro/Odômetro e, para medidores mistos, a categoria.');return;}
   report=audit(readings,{heavy,light});
   for(const k of ['unique','equipment'])show(k,num(report.stats[k]));
   show('critical',num(report.issues.filter(x=>x.severity==='critical').length));show('review',num(report.issues.filter(x=>x.severity==='review').length));
   show('status',num(totals.rows)+' linhas em abas reconhecidas · '+num(report.stats.comparisons)+' comparações · '+num(report.stats.duplicates)+' duplicatas ignoradas · '+num(totals.invalidDate)+' datas inválidas · '+num(totals.withoutReading)+' sem leitura utilizável · '+num(totals.unknownUnit)+' campos sem unidade compatível · '+num(totals.excluded)+' excluídos (ARLA/empilhadeiras/outros combustíveis fora do escopo O2P) · '+num(totals.unsupportedSheet)+' abas não reconhecidas · '+num(report.stats.noCategory)+' comparações km sem limite de categoria.');
   page=0;el('results').hidden=false;render();
  }catch(e){if(alive&&authorized()&&token===generation)show('status',e.message==='limit'?'Limite de 250 mil linhas atingido. Divida os relatórios.':'Não foi possível ler ou analisar os relatórios. Confira o formato e as colunas.');}
  finally{busy=false;if(alive)enabled();}
 });
 enabled();
 return Object.freeze({clear,refresh:enabled,destroy(){alive=false;generation++;report=null;reviews.clear();root.replaceChildren();}});
}
