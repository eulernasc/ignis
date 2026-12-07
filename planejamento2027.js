/* IGNIS · Acompanhamento de Performance — tratativas por placa, limites inferior/superior e filtros mensais.
   O estado desta tela usa o salvamento leve já existente do IGNIS. */
'use strict';
function ignisPlanEsc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

function ignisPlanConfig(){
  if(!state.planejamento2027 || typeof state.planejamento2027!=='object')state.planejamento2027={};
  const c=state.planejamento2027;
  if(!c.metas || typeof c.metas!=='object')c.metas={};
  for(const [group,def] of Object.entries({pesada:90,leve:93,maquinas:95})){
    const n=Number(c.metas[group]);if(!Number.isFinite(n)||n<=0||n>150)c.metas[group]=def;
  }
  if(!Number.isFinite(Number(c.limiteSuperior))||Number(c.limiteSuperior)<=100||Number(c.limiteSuperior)>200)c.limiteSuperior=110;
  if(!Array.isArray(c.tratativas))c.tratativas=[];
  return c;
}

// Empilhadeiras não participam do Acompanhamento de Performance.
 // A exclusão é apenas de leitura: dados e ocorrências permanecem no Firebase.
function ignisPlanEmpilhadeiraPlates(){
  const placas=new Set();
  const inclui=item=>{
    const placa=String(item?.placa||'').trim().toUpperCase();
    if(!placa)return;
    const tipo=[item?.tipoIgnis,item?.tipo,item?.tipoVeiculo,item?.categoria].filter(Boolean).join(' ').toLowerCase();
    const modelo=String(item?.modelo||'').toUpperCase();
    if(placa.startsWith('EMP')||tipo.includes('empilhadeira')||modelo.includes('MOFFETT')||modelo.includes('EMPILHADEIRA'))
      placas.add(placa);
  };
  (state.maquinas||[]).forEach(inclui);
  (state.abastecimentos||[]).forEach(a=>{
    inclui(a);
    const tipo=typeof getTipoIgnis==='function'?getTipoIgnis(a):a?.tipoIgnis;
    if(tipo==='empilhadeira'){
      const placa=String(a?.placa||'').trim().toUpperCase();
      if(placa)placas.add(placa);
    }
  });
  return placas;
}
function ignisPlanGroup(tipo){
  if(tipo==='pesada')return 'pesada';
  if(tipo==='leve')return 'leve';
  if(['maquina','trator'].includes(tipo))return 'maquinas';
  return '';
}

function ignisPlanMonthOf(a){
  const p=a?.periodoId?state.semanas?.[a.periodoId]:null;
  return String(p?.dataFim||p?.dataIni||a?.data||'').slice(0,7);
}

function ignisPlanMonthChoices(){
  const months=new Set([ignisPlanLocalDate().slice(0,7)]);
  Object.values(state.semanas||{}).forEach(p=>{const m=String(p?.dataFim||p?.dataIni||'').slice(0,7);if(/^\d{4}-\d\d$/.test(m))months.add(m);});
  (state.abastecimentos||[]).forEach(a=>{if(!a?.periodoId){const m=String(a?.data||'').slice(0,7);if(/^\d{4}-\d\d$/.test(m))months.add(m);}});
  ignisPlanConfig().tratativas.forEach(t=>{const m=String(t?.mes||'');if(/^\d{4}-\d{2}$/.test(m))months.add(m);});
  return [...months].sort().reverse();
}

function ignisPlanMonthLabel(month){
  const [year,m]=month.split('-');const names=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  return (names[Number(m)-1]||month)+' de '+year;
}

function ignisPlanPeriodSpec(){
  const months=ignisPlanMonthChoices();
  if(!window._ignisPlanMonth||!months.includes(window._ignisPlanMonth))
    window._ignisPlanMonth=months[0]||ignisPlanLocalDate().slice(0,7);
  const month=window._ignisPlanMonth;
  const mode=window._ignisPlanPeriodMode==='custom'?'custom':'month';
  const last=new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate();
  const monthStart=month+'-01',monthEnd=month+'-'+String(last).padStart(2,'0');
  if(!window._ignisPlanStart)window._ignisPlanStart=monthStart;
  if(!window._ignisPlanEnd)window._ignisPlanEnd=monthEnd;
  const start=mode==='custom'?window._ignisPlanStart:monthStart;
  const end=mode==='custom'?window._ignisPlanEnd:monthEnd;
  const valid=/^\d{4}-\d{2}-\d{2}$/.test(start)&&/^\d{4}-\d{2}-\d{2}$/.test(end)&&start<=end;
  const rangeStart=valid?start:monthStart,rangeEnd=valid?end:monthEnd;
  const matchingMonths=[];
  let current=rangeStart.slice(0,7)+'-01',i=0;
  while(current.slice(0,7)<=rangeEnd.slice(0,7)&&i++<240){
    matchingMonths.push(current.slice(0,7));
    const y=Number(current.slice(0,4)),m=Number(current.slice(5,7));
    current=new Date(Date.UTC(y,m,1)).toISOString().slice(0,10);
  }
  return {mode,month,months:matchingMonths,start:rangeStart,end:rangeEnd,caseMonth:mode==='custom'?rangeEnd.slice(0,7):month,valid};
}
function ignisPlanSetPeriodMode(mode){
  if(!['month','custom'].includes(mode))return;
  window._ignisPlanPeriodMode=mode;
  ignisPlanRender();
}
function ignisPlanSetMonth(month){
  if(!/^\d{4}-\d{2}$/.test(month))return;
  window._ignisPlanMonth=month;
  const last=new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate();
  window._ignisPlanStart=month+'-01';
  window._ignisPlanEnd=month+'-'+String(last).padStart(2,'0');
  ignisPlanRender();
}
function ignisPlanSetCustomDate(field,value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return;
  const start=field==='start'?value:window._ignisPlanStart;
  const end=field==='end'?value:window._ignisPlanEnd;
  if(start&&end&&start>end){
    showToast('A data inicial não pode ser posterior à data final.','error');
    ignisPlanRender();return;
  }
  window[field==='start'?'_ignisPlanStart':'_ignisPlanEnd']=value;
  window._ignisPlanPeriodMode='custom';
  ignisPlanRender();
}
function ignisPlanRawDate(a){
  const date=String(a?.data||'').slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date)?date:'';
}
function ignisPlanSummary(period,empilhadeiras=ignisPlanEmpilhadeiraPlates()){
  const groups=new Map(),conf=ignisPlanConfig();
  const isCustom=period&&typeof period==='object';
  const selectedMonth=isCustom?'':String(period||'');
  for(const a of state.abastecimentos||[]){
    if(isCustom){
      // Apenas datas reais de cada abastecimento entram no período exato.
      const actual=ignisPlanRawDate(a);
      if(!actual||actual<period.start||actual>period.end)continue;
    }else if(ignisPlanMonthOf(a)!==selectedMonth)continue;
    const placa=String(a.placa||'').trim().toUpperCase();
    if(!placa||empilhadeiras.has(placa))continue;
    const tipo=typeof getTipoIgnis==='function'?getTipoIgnis(a):String(a.tipoIgnis||'');
    const grupo=ignisPlanGroup(tipo);
    if(!grupo)continue;
    const key=grupo+'|'+placa;let x=groups.get(key);
    if(!x){x={placa,grupo,operacao:getMaquina(placa)?.operacao||a.operacao||'',litros:0,atividade:0,meta:0,metasoma:0,metapeso:0};groups.set(key,x);}
    const l=Number(a.litros)||0,h=Number(a.horas)||0;if(l<=0||h<=0)continue;
    x.litros+=l;x.atividade+=h;
    const m=Number(a.metaIdeal||getMaquina(placa)?.meta||0);
    if(m>0){x.metasoma+=m*l;x.metapeso+=l;}
  }
  return [...groups.values()].filter(x=>x.litros>0&&x.atividade>0).map(x=>{
    const kmL=x.grupo==='pesada'||x.grupo==='leve';
    const media=kmL?x.atividade/x.litros:x.litros/x.atividade;
    const meta=x.metapeso>0?x.metasoma/x.metapeso:0;
    const eficiencia=meta>0?(kmL?media/meta*100:meta/media*100):null;
    const limite=Number(conf.metas[x.grupo]),limiteSuperior=Number(conf.limiteSuperior);
    return {...x,media,meta,eficiencia,limite,limiteSuperior,unidade:kmL?'km/L':'L/h',
      atividadeUnidade:kmL?'km':'h',abaixo:eficiencia!==null&&eficiencia<limite,
      acima:eficiencia!==null&&eficiencia>limiteSuperior};
  });
}
function ignisPlanCaseActive(t){return ignisPlanActionState(t)!=='realizada';}
function ignisPlanCasesInMonths(months,grupo,placa){
  const set=new Set(months);
  return ignisPlanConfig().tratativas.filter(t=>(set.has(t.mes)||ignisPlanCaseActive(t))&&t.grupo===grupo&&String(t.placa).toUpperCase()===String(placa).toUpperCase())
    .sort((a,b)=>String(b.criadoEm||'').localeCompare(String(a.criadoEm||'')));
}

function ignisPlanActionState(t){
  if(!t)return 'sem registro';
  if(t.acaoRealizada===true||t.acaoRealizada==='sim')return 'realizada';
  if(t.acaoRealizada===false||t.acaoRealizada==='nao')return 'pendente';
  return 'não verificada'; // Legados com status "Resolvido" não comprovam a ação
}
function ignisPlanRegisterState(t){
  if(!t)return 'Sem registro';
  return t.statusRegistro||({'Pendente':'Registrada','Em andamento':'Em acompanhamento','Resolvido':'Concluída'}[t.status]||'Registrada');
}
function ignisPlanLocalDate(){const now=new Date();return now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');}
function ignisPlanOverdue(t){
  // Callback seguro para Array.filter/Array.some: o segundo argumento dessas APIs
  // é o índice, não uma data de referência.
  const today=ignisPlanLocalDate();
  return Boolean(t&&ignisPlanActionState(t)!=='realizada'&&/^\d{4}-\d{2}-\d{2}$/.test(String(t.prazo||''))&&t.prazo<today);
}
function ignisPlanFmtDate(date){
  const s=String(date||'');return /^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4):'—';
}
function ignisPlanCauseName(t){
  if(t?.categoria==='Outro'&&String(t?.categoriaOutro||'').trim())
    return 'Outro: '+String(t.categoriaOutro).trim();
  return t?.categoria||'Causa não informada';
}
function ignisPlanCases(mes,grupo,placa){
  return ignisPlanConfig().tratativas.filter(t=>t.grupo===grupo&&String(t.placa).toUpperCase()===String(placa).toUpperCase())
    .sort((a,b)=>String(b.criadoEm||'').localeCompare(String(a.criadoEm||'')));
}
function ignisPlanSafeParam(s){return encodeURIComponent(String(s||'')).replace(/'/g,'%27');}
function ignisPlanChangeRecord(before,next){
  const fields={categoria:'Causa',categoriaOutro:'Outra causa especificada',descricaoCausa:'Descrição da causa',acaoCorretiva:'Ação corretiva',acaoRealizada:'Ação realizada',statusRegistro:'Situação do registro',
    responsavel:'Responsável',prazo:'Prazo',dataAcao:'Data da resolução',diagnosticoConclusao:'Diagnóstico / tratativa realizada',observacao:'Observações'};
  return Object.entries(fields).filter(([k])=>String(before?.[k]??'')!==String(next?.[k]??'')).map(([key,label])=>({
    campo:label,anterior:before?.[key]??'',atual:next?.[key]??''
  }));
}
function ignisPlanHistory(t){
  const arr=Array.isArray(t?.historico)?t.historico:[];
  return arr.map(h=>'<article class="p27-history-item"><div><strong>'+ignisPlanEsc(h.tipo||'Atualização')+'</strong><span>'+ignisPlanEsc(h.autor||'Não identificado')+' · '+ignisPlanEsc(String(h.quando||'').replace('T',' ').slice(0,16))+'</span></div>'+
    (h.alteracoes?.length?'<ul>'+h.alteracoes.map(x=>'<li><b>'+ignisPlanEsc(x.campo)+'</b>: '+ignisPlanEsc(String(x.anterior??'—'))+' → '+ignisPlanEsc(String(x.atual??'—'))+'</li>').join('')+'</ul>':'<p>Atualização registrada.</p>')+'</article>').join('')
  ||'<div class="p27-legacy-note">Ocorrência anterior a esta versão. As alterações antigas não possuem histórico detalhado; as próximas atualizações serão registradas.</div>';
}

function ignisPlanCompactCaseSummary(placa,grupo,records){
  if(!records.length)return '<span class="p27-compact-empty">Sem ocorrência</span>';
  const pending=records.filter(ignisPlanCaseActive);
  const completed=records.length-pending.length;
  const late=pending.filter(ignisPlanOverdue).length;
  const next=pending.filter(t=>/^\d{4}-\d{2}-\d{2}$/.test(String(t.prazo||'')))
    .sort((a,b)=>String(a.prazo).localeCompare(String(b.prazo)))[0];
  return `<div class="p27-compact-cases">
    <div class="p27-compact-badges">
      ${pending.length?`<span class="p27-compact-badge p27-compact-pending">${pending.length} pendente${pending.length===1?'':'s'}</span>`:''}
      ${completed?`<span class="p27-compact-badge p27-compact-done">${completed} concluída${completed===1?'':'s'}</span>`:''}
      ${late?`<span class="p27-compact-badge p27-compact-overdue">${late} vencida${late===1?'':'s'}</span>`:''}
    </div>
    ${next?`<span class="p27-compact-next">Próximo prazo: <strong>${ignisPlanFmtDate(next.prazo)}</strong></span>`:''}
    <button type="button" class="p27-compact-link" onclick="ignisPlanGoToCases('${ignisPlanSafeParam(placa)}','${ignisPlanSafeParam(grupo)}')">
      Ver histórico (${records.length})
    </button>
  </div>`;
}

function ignisPlanInlineCase(t){
  const key=ignisPlanSafeParam(t.id),s=ignisPlanActionState(t),overdue=ignisPlanOverdue(t);
  const isDone=s==='realizada';
  const when=isDone?(t.dataAcao?ignisPlanFmtDate(t.dataAcao):'Data não informada'):ignisPlanFmtDate(t.prazo);
  const status=isDone?'Concluída':overdue?'Vencida':'Pendente';
  return `<div class="p27-inline-case" data-case="${ignisPlanEsc(t.id)}">
    <div class="p27-inline-head"><strong>${ignisPlanEsc(ignisPlanCauseName(t))}</strong>
    <span class="p27-inline-badge ${isDone?'p27-done':overdue?'p27-urgent':'p27-active'}">${status}</span></div>
    <div class="p27-inline-info"><span class="${overdue?'p27-bad':''}">${isDone?'Concluída em':'Prazo'}: <b>${when}</b></span>
    <span>Resp.: ${ignisPlanEsc(t.responsavel||'Não informado')}</span></div>
    <div class="p27-inline-buttons">
      ${!isDone&&ignisPlanCanEdit(t)?`<button type="button" class="p27-mini primary" onclick="ignisPlanQuickFinish('${key}')">Concluir</button>
       <button type="button" class="p27-mini" onclick="ignisPlanToggleExtend('${key}')">Prorrogar</button>`:''}
      ${isDone&&ignisPlanCanEdit(t)?`<button type="button" class="p27-mini" onclick="ignisPlanReopen('${key}')">Reabrir</button>`:''}
      <button type="button" class="p27-mini" onclick="ignisPlanOpen('${ignisPlanSafeParam(t.placa)}','${ignisPlanSafeParam(t.grupo)}','${key}','${ignisPlanSafeParam(t.mes)}')">Detalhes</button>
      <button type="button" class="p27-mini danger" style="display:${window._authUser?.role==='adm'?'inline-flex':'none'}" onclick="ignisPlanDeleteCase('${key}')">Excluir</button>
    </div>
    ${!isDone?`<div class="p27-extend" id="p27-extend-${key}" hidden>
      <label>Nova data<input type="date" min="${ignisPlanLocalDate()}" value="${t.prazo&&t.prazo>=ignisPlanLocalDate()?ignisPlanEsc(t.prazo):ignisPlanLocalDate()}"></label>
      <label>Justificativa<input type="text" maxlength="220" placeholder="Motivo da prorrogação"></label>
      <div class="p27-inline-buttons">
        <button type="button" class="p27-mini primary" onclick="ignisPlanExtend('${key}')">Salvar novo prazo</button>
        <button type="button" class="p27-mini" onclick="ignisPlanToggleExtend('${key}')">Cancelar</button>
      </div>
    </div>`:''}
  </div>`;
}

function ignisPlanCaseById(encoded){
  return ignisPlanConfig().tratativas.find(t=>t.id===decodeURIComponent(encoded))||null;
}

function ignisPlanCanEdit(t){return !window.ignisCaseStore||window.ignisCaseStore.canEdit(window._authUser,t);}
async function ignisPlanPersistCases(before,conf){
  if(!window.ignisCaseStore)return saveState({mode:'light',keys:['planejamento2027'],immediate:true});
  conf.tratativas=await window.ignisCaseStore.apply(before,conf.tratativas,window._authUser);
  return true;
}
function ignisPlanAuthor(){return String(window._authUser?.nome||window._authUser?.id||'Não identificado');}

function ignisPlanAuditUpdate(t,next,label,extra=[]){
  const now=new Date().toISOString();
  next.atualizadoEm=now;next.atualizadoPor=ignisPlanAuthor();
  next.historico=Array.isArray(t.historico)?t.historico.slice():[];
  next.historico.push({id:now+'-'+Math.random().toString(36).slice(2,9),quando:now,autor:ignisPlanAuthor(),tipo:label,
    alteracoes:ignisPlanChangeRecord(t,next).concat(extra)});
  return next;
}

async function ignisPlanCommitInline(mutate,successMessage){
  if(window._ignisPlanSaving){showToast('Já existe uma alteração sendo sincronizada.','info');return false;}
  const conf=ignisPlanConfig(),before=JSON.stringify({tratativas:conf.tratativas,excluidas:conf.excluidas||{}});
  window._ignisPlanSaving=true;
  const status=document.getElementById('p27-inline-save');if(status)status.textContent='Salvando no Firebase...';
  const start=Date.now();
  try{
    mutate(conf);
    const ok=await ignisPlanPersistCases(JSON.parse(before).tratativas,conf);
    if(!ok)throw new Error(window._lastFirebaseSaveError||'Firebase não confirmou o salvamento.');
    ignisPlanRender();showToast(successMessage,'success');
    console.info('IGNIS Performance: operação confirmada em '+((Date.now()-start)/1000).toFixed(1)+'s.');
    return true;
  }catch(err){
    const old=JSON.parse(before);conf.tratativas=old.tratativas;conf.excluidas=old.excluidas;
    ignisPlanRender();showToast('Não foi possível salvar. Alteração revertida.','error');
    console.error('IGNIS Performance: erro de salvamento',err);return false;
  }finally{window._ignisPlanSaving=false;}
}

function ignisPlanQuickFinish(encoded){
  const t=ignisPlanCaseById(encoded);if(!t)return;
  if(!ignisPlanCanEdit(t)){showToast('Você não possui autorização para editar esta ocorrência.','error');return;}
  if(!ignisPlanCaseActive(t)){showToast('Esta ação já está concluída.','info');return;}
  if(window._ignisPlanSaving){showToast('Já existe uma alteração sendo sincronizada.','info');return;}
  const root=ignisPlanModalRoot();
  root.innerHTML=`<div class="p27-backdrop"><form class="p27-editor p27-wide" role="dialog" aria-modal="true" aria-label="Concluir ocorrência" onsubmit="ignisPlanSubmitFinish(event,'${ignisPlanSafeParam(t.id)}')">
      <div class="p27-editor-head"><div><strong>Concluir ocorrência · ${ignisPlanEsc(t.placa)}</strong><small>${ignisPlanEsc(ignisPlanCauseName(t))}</small></div>
      <button type="button" onclick="ignisPlanClose()" aria-label="Fechar">×</button></div>
      <label>Diagnóstico / tratativa realizada *
        <textarea name="diagnosticoConclusao" rows="5" maxlength="1500" required placeholder="Ex.: Foi realizada a troca do bico injetor e a revisão do sistema de alimentação. Seguiremos acompanhando o consumo e o desempenho do equipamento."></textarea></label>
      <p class="p27-action-note">Informe o que foi identificado, o serviço realizado e, se necessário, como será feito o acompanhamento do desempenho.</p>
      <div class="p27-save-state" role="status" aria-live="polite"></div>
      <div class="p27-editor-actions"><button type="button" class="p27-action p27-secondary" onclick="ignisPlanClose()">Cancelar</button>
      <button type="submit" class="p27-action">Confirmar conclusão</button></div></form></div>`;
  document.body?.classList.add('p27-modal-open');
  root.querySelector('textarea')?.focus();
}
async function ignisPlanSubmitFinish(ev,encoded){
  ev.preventDefault();
  const form=ev.currentTarget,t=ignisPlanCaseById(encoded);
  if(window._ignisPlanSaving)return;
  if(!t||!ignisPlanCanEdit(t)){showToast('Ocorrência indisponível ou sem autorização.','error');return;}
  if(!ignisPlanCaseActive(t)){showToast('Esta ação já está concluída.','info');return;}
  const input=form.querySelector('[name="diagnosticoConclusao"]'),diagnostico=String(input?.value||'').trim();
  if(!diagnostico||diagnostico.length>1500){showToast('Informe o diagnóstico da conclusão (até 1500 caracteres).','error');input?.focus();return;}
  const buttons=[...form.querySelectorAll('button')],note=form.querySelector('.p27-save-state');
  buttons.forEach(b=>b.disabled=true);if(input)input.readOnly=true;
  if(note)note.textContent='Salvando no Firebase...';
  const ok=await ignisPlanCommitInline(conf=>{
    const index=conf.tratativas.findIndex(x=>x.id===t.id),current=conf.tratativas[index];
    if(!current||!ignisPlanCanEdit(current)||!ignisPlanCaseActive(current))throw new Error('Ocorrência indisponível ou já concluída.');
    conf.tratativas[index]=ignisPlanAuditUpdate(current,{...current,acaoRealizada:true,dataAcao:ignisPlanLocalDate(),diagnosticoConclusao:diagnostico},'Ação corretiva concluída');
  },'Ação concluída com diagnóstico registrado no histórico.');
  if(ok){if(form.isConnected)ignisPlanClose();}
  else{buttons.forEach(b=>b.disabled=false);if(input)input.readOnly=false;if(note)note.textContent='Não foi possível salvar. Tente novamente.';}
}

function ignisPlanReopen(encoded){
  const t=ignisPlanCaseById(encoded);
  if(!t||!ignisPlanCanEdit(t)){showToast('Ocorrência indisponível ou sem autorização.','error');return;}
  if(ignisPlanCaseActive(t)){showToast('Esta ocorrência já está aberta.','info');return;}
  if(window._ignisPlanSaving)return;
  const root=ignisPlanModalRoot(),prazo=/^\d{4}-\d{2}-\d{2}$/.test(String(t.prazo||''))?t.prazo:ignisPlanLocalDate();
  root.innerHTML=`<div class="p27-backdrop"><form class="p27-editor p27-wide" role="dialog" aria-modal="true" aria-label="Reabrir ocorrência" onsubmit="ignisPlanSubmitReopen(event,'${ignisPlanSafeParam(t.id)}')">
      <div class="p27-editor-head"><div><strong>Reabrir ocorrência · ${ignisPlanEsc(t.placa)}</strong><small>${ignisPlanEsc(ignisPlanCauseName(t))}</small></div>
      <button type="button" onclick="ignisPlanClose()" aria-label="Fechar">×</button></div>
      <label>Motivo da reabertura *
        <textarea name="motivo" rows="3" maxlength="1500" required placeholder="Ex.: Conclusão registrada por engano; aguardando diagnóstico da manutenção."></textarea></label>
      <label>Prazo para resolução *<input type="date" name="prazo" required value="${ignisPlanEsc(prazo)}"></label>
      <p class="p27-action-note">A ocorrência voltará a ficar em aberto ou vencida, conforme o prazo. A conclusão anterior permanecerá no histórico.</p>
      <div class="p27-save-state" role="status" aria-live="polite"></div>
      <div class="p27-editor-actions"><button type="button" class="p27-action p27-secondary" onclick="ignisPlanClose()">Cancelar</button>
      <button type="submit" class="p27-action">Confirmar reabertura</button></div></form></div>`;
  document.body?.classList.add('p27-modal-open');
  root.querySelector('textarea')?.focus();
}
async function ignisPlanSubmitReopen(ev,encoded){
  ev.preventDefault();
  const form=ev.currentTarget,t=ignisPlanCaseById(encoded);
  if(window._ignisPlanSaving)return;
  if(!t||!ignisPlanCanEdit(t)){showToast('Ocorrência indisponível ou sem autorização.','error');return;}
  if(ignisPlanCaseActive(t)){showToast('Esta ocorrência já está aberta.','info');return;}
  const input=form.querySelector('[name="motivo"]'),date=form.querySelector('[name="prazo"]');
  const motivo=String(input?.value||'').trim(),prazo=String(date?.value||'');
  if(!motivo||motivo.length>1500||!/^\d{4}-\d{2}-\d{2}$/.test(prazo)){showToast('Informe o motivo da reabertura e o prazo.','error');return;}
  const buttons=[...form.querySelectorAll('button')],note=form.querySelector('.p27-save-state');
  buttons.forEach(b=>b.disabled=true);if(input)input.readOnly=true;if(date)date.readOnly=true;
  if(note)note.textContent='Salvando no Firebase...';
  const ok=await ignisPlanCommitInline(conf=>{
    const index=conf.tratativas.findIndex(x=>x.id===t.id),current=conf.tratativas[index];
    if(!current||!ignisPlanCanEdit(current)||ignisPlanCaseActive(current))throw new Error('Ocorrência indisponível ou já aberta.');
    const next={...current,acaoRealizada:false,dataAcao:'',diagnosticoConclusao:'',prazo};
    if(ignisPlanRegisterState(current)==='Concluída'){next.statusRegistro='Em acompanhamento';next.status='Em andamento';}
    conf.tratativas[index]=ignisPlanAuditUpdate(current,next,'Ocorrência reaberta',[{campo:'Motivo da reabertura',anterior:'',atual:motivo}]);
  },'Ocorrência reaberta e registrada no histórico.');
  if(ok){if(form.isConnected)ignisPlanClose();}
  else{buttons.forEach(b=>b.disabled=false);if(input)input.readOnly=false;if(date)date.readOnly=false;if(note)note.textContent='Não foi possível salvar. Tente novamente.';}
}

function ignisPlanToggleExtend(encoded){
  const panel=document.getElementById('p27-extend-'+encoded);
  if(!panel)return;panel.hidden=!panel.hidden;
  if(!panel.hidden)panel.querySelector('input[type="date"]')?.focus();
}

async function ignisPlanExtend(encoded){
  const t=ignisPlanCaseById(encoded),panel=document.getElementById('p27-extend-'+encoded);
  if(!t||!panel)return;
  if(!ignisPlanCanEdit(t)){showToast('Você não possui autorização para editar esta ocorrência.','error');return;}
  const prazo=String(panel.querySelector('input[type="date"]')?.value||'');
  const motivo=String(panel.querySelector('input[type="text"]')?.value||'').trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(prazo)||prazo<ignisPlanLocalDate()||(t.prazo&&prazo<=t.prazo)){
    showToast('Informe uma data futura, posterior ao prazo anterior.','error');return;
  }
  if(motivo.length<5){showToast('Informe o motivo da prorrogação.','error');return;}
  await ignisPlanCommitInline(conf=>{
    const index=conf.tratativas.findIndex(x=>x.id===t.id);if(index<0)throw new Error('Ocorrência não encontrada');
    conf.tratativas[index]=ignisPlanAuditUpdate(t,{...t,prazo,acaoRealizada:false,dataAcao:'',motivoProrrogacao:motivo},
      'Prazo prorrogado',[{campo:'Justificativa',anterior:'',atual:motivo}]);
  },'Novo prazo salvo e registrado no histórico.');
}

async function ignisPlanDeleteCase(encoded){
  if(window._authUser?.role!=='adm'){showToast('Somente o ADM Master pode excluir ocorrências.','error');return;}
  const t=ignisPlanCaseById(encoded);if(!t)return;
  if(!confirm('Excluir definitivamente a ocorrência de '+ignisPlanCauseName(t)+' da placa '+t.placa+'?'))return;
  await ignisPlanCommitInline(conf=>{
    conf.tratativas=conf.tratativas.filter(x=>x.id!==t.id);
    if(!conf.excluidas||typeof conf.excluidas!=='object')conf.excluidas={};
    conf.excluidas[t.id]=new Date().toISOString();
  },'Ocorrência excluída.');
}

function ignisPlanFilterMarkup({period,months,mon,faixaFilter,groupFilter,statusFilter,operacaoFilter,placaFilter,operations,placas,labels}){
 const selectOptions=(arr,value)=>arr.map(([v,l])=>`<option value="${ignisPlanEsc(v)}" ${value===v?'selected':''}>${ignisPlanEsc(l)}</option>`).join('');
 const segmented=(options,current,action)=>options.map(([v,l])=>`<button type="button" class="${current===v?'active':''}" aria-pressed="${current===v}" onclick="${action(v)}">${l}</button>`).join('');
 return `<div class="ignis-filterbar p27-filterbar" aria-label="Filtros de Acompanhamento de Performance">
   <div class="ignis-filter-control ignis-filter-period-mode"><span class="ignis-filter-caption">Período</span>
     <div class="ignis-filter-segments" role="group" aria-label="Tipo de período">
       ${segmented([['month','Mensal'],['custom','Personalizado']],period.mode,v=>`ignisPlanSetPeriodMode('${v}')`)}
     </div></div>
   ${period.mode==='month'?`<label class="ignis-filter-control ignis-filter-month">
     <span class="ignis-filter-caption">Mês</span>
     <select class="ignis-filter-field" id="p27-month" onchange="ignisPlanSetMonth(this.value)">
       ${selectOptions(months.map(m=>[m,ignisPlanMonthLabel(m)]),mon)}
     </select></label>`:
     `<div class="ignis-filter-control ignis-filter-range"><span class="ignis-filter-caption">De / Até</span>
       <div class="ignis-filter-dates">
         <input class="ignis-filter-field" aria-label="Data inicial" type="date" value="${period.start}" onchange="ignisPlanSetCustomDate('start',this.value)">
         <span>até</span>
         <input class="ignis-filter-field" aria-label="Data final" type="date" value="${period.end}" onchange="ignisPlanSetCustomDate('end',this.value)">
       </div></div>`}
   <div class="ignis-filter-control ignis-filter-level"><span class="ignis-filter-caption">Faixa de performance</span>
     <div class="ignis-filter-segments" role="group" aria-label="Faixa de performance">
       ${segmented([['ambos','Ambos'],['abaixo','Abaixo'],['acima','Acima']],faixaFilter,v=>`window._ignisPlanFaixa='${v}';ignisPlanRender()`)}
     </div></div>
   ${window.ignisMultiFilter.render("planOperation",{
     caption:"Operação",title:"Operações",subtitle:"Selecione uma ou mais operações",
     allLabel:"Todas as operações",countLabel:"operações",placeholder:"Buscar operação",
     className:"ignis-filter-operation",allowEmpty:true,emptyLabel:"Nenhuma operação",options:operations.map(op=>[op,op]),
     initial:operacaoFilter?[operacaoFilter]:[],onApply:()=>ignisPlanRender()})}
   ${window.ignisMultiFilter.render("planPlate",{
     caption:"Placa / equipamento",title:"Placas",subtitle:"Selecione uma ou mais placas",
     allLabel:"Todas as placas",countLabel:"placas",placeholder:"Buscar placa",
     className:"ignis-filter-plate",allowEmpty:true,emptyLabel:"Nenhuma placa",options:placas.map(placa=>[placa,placa]),
     initial:placaFilter?[placaFilter]:[],onApply:()=>ignisPlanRender()})}
   ${window.ignisMultiFilter.render("planGroup",{
     caption:"Tipo de veículo",title:"Tipos de veículo",subtitle:"Selecione um ou mais tipos",
     allLabel:"Todos os tipos",countLabel:"tipos",placeholder:"Buscar tipo",
     className:"ignis-filter-group",allowEmpty:true,emptyLabel:"Nenhum tipo",options:Object.entries(labels),
     initial:groupFilter?[groupFilter]:[],onApply:()=>ignisPlanRender()})}
   <label class="ignis-filter-control ignis-filter-status"><span class="ignis-filter-caption">Situação</span>
     <select class="ignis-filter-field" onchange="window._ignisPlanStatus=this.value;ignisPlanRender()">
       ${selectOptions([
         ['','Todas as situações'],['sem-tratativa','Sem registro'],['pendente','Ações pendentes'],
         ['vencido','Prazos vencidos'],['resolvido','Ações realizadas'],['registro-concluido','Registros concluídos']
       ],statusFilter)}
     </select></label>
   <label class="ignis-filter-control ignis-filter-search"><span class="ignis-filter-caption">Busca</span>
     <input class="ignis-filter-field" type="search" id="p27-search" placeholder="Placa, operação, causa ou responsável"
       value="${ignisPlanEsc(window._ignisPlanQuery||'')}" oninput="ignisPlanSearch(this.value)">
   </label>
   <button class="ignis-filter-clear" type="button" onclick="ignisPlanResetFilters()">Limpar filtros</button>
 </div>
 ${period.mode==='custom'?'<p class="p27-period-hint">A eficiência usa as datas individuais de abastecimento dentro do intervalo. Ocorrências dos meses abrangidos permanecem acessíveis.</p>':''}`;
}

function ignisPlanTabs(){
  const cases=window._ignisPlanTab==='ocorrencias';
  return `<nav class="p27-tabs" aria-label="Áreas de Acompanhamento">
    <button type="button" class="${!cases?'is-active':''}" onclick="ignisPlanSwitchTab('performance')">Performance</button>
    <button type="button" class="${cases?'is-active':''}" onclick="ignisPlanSwitchTab('ocorrencias')">Ocorrências</button></nav>`;
}

function ignisPlanSwitchTab(tab){
  if(!['performance','ocorrencias'].includes(tab))return;
  ignisPlanClose();
  window._ignisPlanTab=tab;
  ignisPlanRender();
}

function ignisPlanGoToCases(encodedPlaca,encodedGrupo){
  const placa=decodeURIComponent(encodedPlaca).trim().toUpperCase();
  const grupo=decodeURIComponent(encodedGrupo);
  if(!placa||!['pesada','leve','maquinas'].includes(grupo))return;
  ignisPlanClose();
  window._ignisPlanTab='ocorrencias';
  window._ignisCaseMonth='';
  window._ignisCaseStatus='todas';
  window._ignisCaseQuery='';
  ['planCasesGroup','planCasesOperation','planCasesPlate'].forEach(k=>window.ignisMultiFilter?.reset(k));
  ignisPlanRender();
  window.ignisMultiFilter?.setSelection('planCasesGroup',[grupo]);
  window.ignisMultiFilter?.setSelection('planCasesPlate',[placa]);
  document.getElementById('page-planejamento')?.scrollIntoView?.({behavior:'smooth',block:'start'});
}

function ignisPlanCaseOperation(t){
  return String(t.operacao||(typeof getMaquina==='function'?getMaquina(t.placa)?.operacao:'')||'').trim();
}

function ignisPlanCasesSearch(value){
  window._ignisCaseQuery=String(value||'');
  const pos=document.getElementById('p27-case-search')?.selectionStart??0;
  ignisPlanRender();
  const input=document.getElementById('p27-case-search');
  if(input){input.focus();input.setSelectionRange(Math.min(pos,input.value.length),Math.min(pos,input.value.length));}
}

const ignisPlanCaseMonthNames=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
function ignisPlanCaseMonthGrid(year,selected){
  const current=ignisPlanLocalDate().slice(0,7);
  return ignisPlanCaseMonthNames.map((name,i)=>{
    const value=year+'-'+String(i+1).padStart(2,'0');
    const active=selected===value,now=value===current;
    return '<button type="button" class="p27-month-cell'+(active?' is-selected':'')+(now?' is-current':'')+
      '" aria-label="'+name+' de '+year+'" aria-pressed="'+active+
      '" onclick="ignisPlanCaseMonthSelect(\''+value+'\')">'+name+'</button>';
  }).join('');
}
function ignisPlanCaseMonthMarkup(month){
  const valid=/^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const display=valid?ignisPlanMonthLabel(month):'Todos os meses';
  const year=Number((valid?month:ignisPlanLocalDate()).slice(0,4));
  return `<div class="ignis-filter-control p27-month-filter" id="p27-month-filter">
    <span class="ignis-filter-caption" id="p27-month-caption">Mês de abertura / referência</span>
    <button type="button" class="p27-month-trigger" aria-expanded="false" aria-haspopup="dialog"
      aria-labelledby="p27-month-caption p27-month-value" onclick="ignisPlanCaseMonthToggle()">
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/></svg>
      <span id="p27-month-value">${ignisPlanEsc(display)}</span>
      <svg class="p27-month-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
    </button>
    <div class="p27-month-popover" role="dialog" aria-label="Escolher mês da ocorrência" hidden>
      <div class="p27-month-header">
        <span class="p27-month-title">Selecionar mês</span>
        <div class="p27-month-year-nav">
          <button type="button" aria-label="Ano anterior" onclick="ignisPlanCaseMonthMove(-1)">&#8249;</button>
          <strong class="p27-month-year">${year}</strong>
          <button type="button" aria-label="Ano seguinte" onclick="ignisPlanCaseMonthMove(1)">&#8250;</button>
        </div>
      </div>
      <div class="p27-month-grid" role="group" aria-label="Escolher um dos doze meses">
        ${ignisPlanCaseMonthGrid(year,month)}
      </div>
      <div class="p27-month-footer">
        <button type="button" onclick="ignisPlanCaseMonthSelect('')">Todos os meses</button>
        <button type="button" class="p27-month-now" onclick="ignisPlanCaseMonthSelect(ignisPlanLocalDate().slice(0,7))">Este mês</button>
      </div>
    </div>
  </div>`;
}
function ignisPlanCaseMonthClose(){
  const picker=document.getElementById('p27-month-filter');
  if(!picker)return;
  picker.classList.remove('is-open');
  const popover=picker.querySelector('.p27-month-popover');
  if(popover)popover.hidden=true;
  picker.querySelector('.p27-month-trigger')?.setAttribute('aria-expanded','false');
}
function ignisPlanCaseMonthToggle(){
  const picker=document.getElementById('p27-month-filter');
  if(!picker)return;
  if(picker.classList.contains('is-open')){ignisPlanCaseMonthClose();return;}
  const selected=String(window._ignisCaseMonth||'');
  const year=Number((/^\d{4}-\d{2}$/.test(selected)?selected:ignisPlanLocalDate()).slice(0,4));
  picker.querySelector('.p27-month-year').textContent=String(year);
  picker.querySelector('.p27-month-grid').innerHTML=ignisPlanCaseMonthGrid(year,selected);
  picker.classList.add('is-open');
  picker.querySelector('.p27-month-popover').hidden=false;
  picker.querySelector('.p27-month-trigger')?.setAttribute('aria-expanded','true');
}
function ignisPlanCaseMonthMove(direction){
  const picker=document.getElementById('p27-month-filter');
  if(!picker)return;
  const yearNode=picker.querySelector('.p27-month-year');
  const year=Number(yearNode?.textContent||0)+Number(direction);
  if(!Number.isInteger(year)||year<1900||year>2100)return;
  yearNode.textContent=String(year);
  picker.querySelector('.p27-month-grid').innerHTML=ignisPlanCaseMonthGrid(year,String(window._ignisCaseMonth||''));
}
function ignisPlanCaseMonthSelect(value){
  if(value&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))return;
  window._ignisCaseMonth=value;
  ignisPlanRender();
}
document.addEventListener('click',event=>{
  const picker=document.getElementById('p27-month-filter');
  if(picker&&!picker.contains(event.target))ignisPlanCaseMonthClose();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape')ignisPlanCaseMonthClose();
});

function ignisPlanCasesReset(){
  window._ignisCaseQuery='';window._ignisCaseStatus='todas';window._ignisCaseMonth='';
  ['planCasesGroup','planCasesOperation','planCasesPlate'].forEach(k=>window.ignisMultiFilter?.reset(k));
  ignisPlanRender();
}

function ignisPlanCasesView(root,conf){
  const groups={pesada:'Frota Pesada',leve:'Frota Leve',maquinas:'Máquinas'};
  const excluded=ignisPlanEmpilhadeiraPlates();
  const all=conf.tratativas.filter(t=>!excluded.has(String(t.placa||'').trim().toUpperCase()))
    .sort((a,b)=>String(b.criadoEm||b.mes||'').localeCompare(String(a.criadoEm||a.mes||'')));
  const groupSelected=window.ignisMultiFilter.selected('planCasesGroup');
  const groupRows=all.filter(t=>groupSelected===null||groupSelected.has(t.grupo));
  const operations=[...new Set(groupRows.map(ignisPlanCaseOperation).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const opSelected=window.ignisMultiFilter.selected('planCasesOperation');
  const validOps=opSelected instanceof Set?new Set([...opSelected].filter(o=>operations.includes(o))):null;
  const effectiveOps=opSelected instanceof Set&&opSelected.size>0&&!validOps.size?null:validOps;
  const plates=[...new Set(groupRows.filter(t=>effectiveOps===null||effectiveOps.has(ignisPlanCaseOperation(t)))
    .map(t=>String(t.placa||'').trim().toUpperCase()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const gs=window.ignisMultiFilter.render('planCasesGroup',{caption:'Tipo de veículo',title:'Tipos de veículo',subtitle:'Selecione um ou mais tipos',
    allLabel:'Todos os tipos',emptyLabel:'Nenhum tipo',countLabel:'tipos',placeholder:'Buscar tipo',className:'ignis-filter-group',
    options:Object.entries(groups),allowEmpty:true,onApply:()=>ignisPlanRender()});
  const os=window.ignisMultiFilter.render('planCasesOperation',{caption:'Operação',title:'Operações',subtitle:'Selecione uma ou mais operações',
    allLabel:'Todas as operações',emptyLabel:'Nenhuma operação',countLabel:'operações',placeholder:'Buscar operação',
    className:'ignis-filter-operation',options:operations.map(x=>[x,x]),allowEmpty:true,onApply:()=>ignisPlanRender()});
  const ps=window.ignisMultiFilter.render('planCasesPlate',{caption:'Placa / equipamento',title:'Placas',subtitle:'Selecione uma ou mais placas',
    allLabel:'Todas as placas',emptyLabel:'Nenhuma placa',countLabel:'placas',placeholder:'Buscar placa',
    className:'ignis-filter-plate',options:plates.map(x=>[x,x]),allowEmpty:true,onApply:()=>ignisPlanRender()});
  const g=window.ignisMultiFilter.selected('planCasesGroup'),o=window.ignisMultiFilter.selected('planCasesOperation'),pl=window.ignisMultiFilter.selected('planCasesPlate');
  const status=window._ignisCaseStatus||'todas',month=window._ignisCaseMonth||'';
  const query=String(window._ignisCaseQuery||'').trim().toUpperCase();
  const visible=all.filter(t=>{
    if(g instanceof Set&&!g.has(t.grupo))return false;
    if(o instanceof Set&&!o.has(ignisPlanCaseOperation(t)))return false;
    if(pl instanceof Set&&!pl.has(String(t.placa||'').trim().toUpperCase()))return false;
    if(month&&String(t.criadoEm||t.mes||'').slice(0,7)!==month)return false;
    if(status==='abertas'&&!ignisPlanCaseActive(t))return false;
    if(status==='concluidas'&&ignisPlanCaseActive(t))return false;
    if(status==='vencidas'&&!ignisPlanOverdue(t))return false;
    return !query||[t.placa,ignisPlanCaseOperation(t),t.categoria,t.categoriaOutro,t.descricaoCausa,t.acaoCorretiva,t.responsavel,t.observacao]
      .join(' ').toUpperCase().includes(query);
  });
  const pending=all.filter(ignisPlanCaseActive).length,overdue=all.filter(ignisPlanOverdue).length;
  root.innerHTML=`
  <div class="page-header"><div class="page-header-title"><div class="page-title">Acompanhamento de Performance</div>
    <div class="page-sub">Histórico das tratativas por placa, independente do mês da média.</div></div></div>
  ${ignisPlanTabs()}
  <div class="p27-occ-stats">
    <div class="p27-stat"><span>Total de ocorrências</span><strong>${all.length}</strong></div>
    <div class="p27-stat"><span>Em aberto</span><strong>${pending}</strong></div>
    <div class="p27-stat p27-stat-overdue"><span>Prazos vencidos</span><strong>${overdue}</strong></div>
    <div class="p27-stat"><span>Concluídas</span><strong>${all.length-pending}</strong></div>
  </div>
  <div class="p27-panel"><div class="p27-panel-head"><div><strong>Histórico de ocorrências</strong>
    <p>Os registros concluídos continuam salvos e cada novo problema gera uma ocorrência independente.</p></div></div>
    <div class="ignis-filterbar p27-filterbar p27-occ-filters" aria-label="Filtros das ocorrências">
      ${gs}${os}${ps}
      <label class="ignis-filter-control"><span class="ignis-filter-caption">Situação</span>
        <select class="ignis-filter-field" onchange="window._ignisCaseStatus=this.value;ignisPlanRender()">
        ${[['todas','Todas as situações'],['abertas','Em aberto'],['vencidas','Prazos vencidos'],['concluidas','Concluídas']]
          .map(([value,label])=>`<option value="${value}" ${status===value?'selected':''}>${label}</option>`).join('')}
        </select></label>
      ${ignisPlanCaseMonthMarkup(month)}
      <label class="ignis-filter-control ignis-filter-search"><span class="ignis-filter-caption">Busca</span>
        <input class="ignis-filter-field" id="p27-case-search" type="search" value="${ignisPlanEsc(window._ignisCaseQuery||'')}"
          placeholder="Placa, causa ou responsável" oninput="ignisPlanCasesSearch(this.value)"></label>
      <button type="button" class="ignis-filter-clear" onclick="ignisPlanCasesReset()">Limpar filtros</button>
    </div>
    <div class="p27-results-count">${visible.length} ocorrência(s) encontrada(s)</div>
    <div class="p27-occ-grid">
      ${visible.length?visible.map(t=>{
        const done=!ignisPlanCaseActive(t),late=ignisPlanOverdue(t);
        const current=done?'Concluída':late?'Vencida':'Em aberto';
        const badge=done?'p27-done':late?'p27-urgent':'p27-active';
        const id=ignisPlanSafeParam(t.id),plate=ignisPlanSafeParam(t.placa),group=ignisPlanSafeParam(t.grupo),mes=ignisPlanSafeParam(t.mes);
        const opened=t.criadoEm?'Aberta em '+ignisPlanFmtDate(t.criadoEm):'Referência: '+ignisPlanMonthLabel(String(t.mes||''));
        return `<article class="p27-occ-card">
          <div class="p27-occ-head"><div><strong>${ignisPlanEsc(t.placa||'Sem placa')}</strong>
            <small>${ignisPlanEsc(groups[t.grupo]||t.grupo||'Sem grupo')} · ${ignisPlanEsc(ignisPlanCaseOperation(t)||'Sem operação')}</small>
          </div><span class="p27-inline-badge ${badge}">${current}</span></div>
          <div class="p27-occ-cause"><strong>${ignisPlanEsc(ignisPlanCauseName(t))}</strong><p>${ignisPlanEsc(t.descricaoCausa||t.observacao||'Sem descrição')}</p></div>
          ${done&&t.diagnosticoConclusao?`<div class="p27-occ-cause"><strong>Diagnóstico / tratativa realizada</strong><p style="white-space:pre-wrap;overflow-wrap:anywhere">${ignisPlanEsc(t.diagnosticoConclusao)}</p></div>`:''}
          <div class="p27-occ-details">
            <span>${ignisPlanEsc(opened)}</span><span>Responsável: <b>${ignisPlanEsc(t.responsavel||'Não informado')}</b></span>
            <span>${done?'Concluída em':'Prazo'}: <b>${ignisPlanFmtDate(done?t.dataAcao:t.prazo)}</b></span>
            <span>Situação do registro: <b>${ignisPlanEsc(ignisPlanRegisterState(t))}</b></span>
          </div>
          <div class="p27-occ-buttons">
            <button type="button" class="p27-action" onclick="ignisPlanOpen('${plate}','${group}','${id}','${mes}')">Detalhes / editar</button>
            ${!done&&ignisPlanCanEdit(t)?`<button type="button" class="p27-mini primary" onclick="ignisPlanQuickFinish('${id}')">Concluir</button>
              <button type="button" class="p27-mini" onclick="ignisPlanToggleExtend('${id}')">Prorrogar</button>`:''}
            ${done&&ignisPlanCanEdit(t)?`<button type="button" class="p27-mini" onclick="ignisPlanReopen('${id}')">Reabrir</button>`:''}
            <button type="button" class="p27-mini" onclick="ignisPlanOpen('${plate}','${group}','','${ignisPlanLocalDate().slice(0,7)}')">Nova ocorrência</button>
            <button type="button" class="p27-mini danger" style="display:${window._authUser?.role==='adm'?'inline-flex':'none'}" onclick="ignisPlanDeleteCase('${id}')">Excluir</button>
          </div>
          ${!done?`<div class="p27-extend" id="p27-extend-${id}" hidden>
            <label>Nova data<input type="date" min="${ignisPlanLocalDate()}"
              value="${t.prazo&&t.prazo>=ignisPlanLocalDate()?ignisPlanEsc(t.prazo):ignisPlanLocalDate()}"></label>
            <label>Justificativa<input type="text" maxlength="220" placeholder="Motivo da prorrogação"></label>
            <div class="p27-inline-buttons">
              <button type="button" class="p27-mini primary" onclick="ignisPlanExtend('${id}')">Salvar novo prazo</button>
              <button type="button" class="p27-mini" onclick="ignisPlanToggleExtend('${id}')">Cancelar</button>
            </div>
          </div>`:''}
          </article>`;
      }).join(''):'<div class="p27-empty">Nenhuma ocorrência encontrada com esses filtros.</div>'}
    </div>
  </div>`;
}

function ignisPlanResetFilters(){
  window._ignisPlanGroup='';window._ignisPlanStatus='';window._ignisPlanQuery='';
  window._ignisPlanFaixa='ambos';window._ignisPlanOperacao='';window._ignisPlanPlaca='';
  ['planOperation','planPlate','planGroup'].forEach(id=>window.ignisMultiFilter?.reset(id));
  window._ignisPlanPeriodMode='month';ignisPlanRender();
}
function ignisPlanRender(){
  const root=document.getElementById('page-planejamento');if(!root)return;
  const conf=ignisPlanConfig();
  if(window._ignisPlanTab==='ocorrencias'){ignisPlanCasesView(root,conf);return;}
  const period=ignisPlanPeriodSpec(),months=ignisPlanMonthChoices();
  const mon=period.month,caseMonth=period.caseMonth;
  const groupFilter=window._ignisPlanGroup||'',statusFilter=window._ignisPlanStatus||'',
    faixaFilter=window._ignisPlanFaixa||'ambos',operacaoFilter=window._ignisPlanOperacao||'',
    placaFilter=window._ignisPlanPlaca||'',q=String(window._ignisPlanQuery||'').trim().toUpperCase();
  const empilhadeiras=ignisPlanEmpilhadeiraPlates();
  const validCase=t=>!empilhadeiras.has(String(t?.placa||'').trim().toUpperCase());
  const list=ignisPlanSummary(period.mode==='custom'?period:mon,empilhadeiras),
    includedMonths=new Set(period.months),cases=conf.tratativas.filter(t=>validCase(t)&&(includedMonths.has(t.mes)||ignisPlanCaseActive(t)));
  const allOverdue=conf.tratativas.filter(t=>validCase(t)&&ignisPlanOverdue(t));
  const rows=list.filter(x=>x.abaixo||x.acima||cases.some(t=>t.placa===x.placa&&t.grupo===x.grupo))
    .map(x=>({...x,ocorrencias:ignisPlanCasesInMonths(period.months,x.grupo,x.placa)}));
  for(const t of cases){
    if(rows.some(x=>x.grupo===t.grupo&&x.placa===t.placa))continue;
    rows.push({placa:t.placa,grupo:t.grupo,operacao:t.operacao||'',media:0,meta:0,eficiencia:null,
      limite:conf.metas[t.grupo]||0,limiteSuperior:Number(conf.limiteSuperior),
      unidade:t.grupo==='maquinas'?'L/h':'km/L',atividade:0,atividadeUnidade:t.grupo==='maquinas'?'h':'km',
      abaixo:false,acima:false,semDados:true,ocorrencias:ignisPlanCasesInMonths(period.months,t.grupo,t.placa)});
  }
  const desvio=x=>x.eficiencia===null?0:x.abaixo?x.limite-x.eficiencia:x.acima?x.eficiencia-x.limiteSuperior:0;
  rows.sort((a,b)=>desvio(b)-desvio(a)||a.placa.localeCompare(b.placa));
  const groupBefore=window.ignisMultiFilter.selected('planGroup');
  const rowsByGroup=rows.filter(x=>groupBefore===null||groupBefore.has(x.grupo));
  const operations=[...new Set(rowsByGroup.map(x=>String(x.operacao||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const opsBefore=window.ignisMultiFilter.selected('planOperation');
  const matchedOps=opsBefore instanceof Set?new Set([...opsBefore].filter(op=>operations.includes(op))):null;
  const opsForPlates=opsBefore instanceof Set&&opsBefore.size>0&&!matchedOps.size?null:matchedOps;
  const placas=[...new Set(rowsByGroup.filter(x=>opsForPlates===null||opsForPlates.has(x.operacao)).map(x=>x.placa))]
    .sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const uncovered=rows.filter(x=>!x.ocorrencias.length).length;
  const unresolved=cases.filter(t=>ignisPlanActionState(t)!=='realizada').length;
  const done=cases.filter(t=>ignisPlanActionState(t)==='realizada').length;
  const labels={pesada:'Frota Pesada',leve:'Frota Leve',maquinas:'Máquinas'};
  // Monta os filtros antes de calcular as linhas para usar seleções confirmadas.
  const filterMarkup=ignisPlanFilterMarkup({period,months,mon,faixaFilter,groupFilter,statusFilter,operacaoFilter,placaFilter,operations,placas,labels});
  const selectedOperations=window.ignisMultiFilter.selected('planOperation');
  const selectedPlates=window.ignisMultiFilter.selected('planPlate');
  const selectedGroups=window.ignisMultiFilter.selected('planGroup');
  const seen=rows.filter(x=>{
    if(faixaFilter==='abaixo'&&!x.abaixo&&!(x.semDados&&x.ocorrencias.some(ignisPlanCaseActive)))return false;
    if(faixaFilter==='acima'&&!x.acima)return false;
    if(selectedOperations instanceof Set&&!selectedOperations.has(x.operacao))return false;
    if(selectedPlates instanceof Set&&!selectedPlates.has(x.placa))return false;
    if(selectedGroups instanceof Set&&!selectedGroups.has(x.grupo))return false;
    if(statusFilter==='sem-tratativa'&&x.ocorrencias.length)return false;
    if(statusFilter==='pendente'&&!x.ocorrencias.some(t=>ignisPlanActionState(t)!=='realizada'))return false;
    if(statusFilter==='vencido'&&!x.ocorrencias.some(ignisPlanOverdue))return false;
    if(statusFilter==='resolvido'&&!x.ocorrencias.some(t=>ignisPlanActionState(t)==='realizada'))return false;
    if(statusFilter==='registro-concluido'&&!x.ocorrencias.some(t=>ignisPlanRegisterState(t)==='Concluída'))return false;
    return !q||(x.placa+' '+x.operacao+' '+x.ocorrencias.map(t=>t.responsavel+' '+ignisPlanCauseName(t)).join(' ')).toUpperCase().includes(q);
  });
  const historyByPlate=new Map();
  for(const t of conf.tratativas){
    if(!validCase(t))continue;
    const key=String(t.grupo||'')+'|'+String(t.placa||'').trim().toUpperCase();
    if(!historyByPlate.has(key))historyByPlate.set(key,[]);
    historyByPlate.get(key).push(t);
  }
  const format=n=>Number(n).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
  root.innerHTML=`
  <div class="page-header"><div class="page-header-title"><div class="page-title">Acompanhamento de Performance</div>
  <div class="page-sub">Registre a causa, acompanhe a ação corretiva e preserve o histórico por placa e equipamento.</div></div></div>
  ${ignisPlanTabs()}
  <div class="p27-info"><strong>Regras de acompanhamento</strong><span>Metas propostas de 90% (pesada), 93% (leve) e 95% (máquinas), ajustáveis após validação operacional.
  A conclusão do <b>registro</b> não significa que a <b>ação corretiva</b> foi realizada.</span></div>
  <div class="p27-top">
    <div class="p27-stat"><span>Abaixo da meta</span><strong>${list.filter(x=>x.abaixo).length}</strong><small>Veículos abaixo do limite</small></div>
    <div class="p27-stat p27-stat-high"><span>Acima de ${format(conf.limiteSuperior)}%</span><strong>${list.filter(x=>x.acima).length}</strong><small>Acima da faixa superior</small></div>
    <div class="p27-stat"><span>Sem registro</span><strong>${uncovered}</strong><small>Veículos aguardando causa</small></div>
    <div class="p27-stat"><span>Ações pendentes</span><strong>${unresolved}</strong><small>Ativas e do período</small></div>
    <div class="p27-stat p27-stat-overdue"><span>Prazos vencidos</span><strong>${allOverdue.length}</strong><small>Todos os períodos · <button type="button" onclick="ignisPlanShowOverdue()">Ver pendências</button></small></div>
    <div class="p27-stat"><span>Ações realizadas</span><strong>${done}</strong><small>No período escolhido</small></div>
  </div>
  <div id="p27-inline-save" class="p27-inline-save" aria-live="polite"></div>
  <div class="p27-panel"><div class="p27-panel-head"><div><strong>Faixa de acompanhamento da eficiência</strong>
    <p>Veículos abaixo da meta do grupo ou acima do limite superior entram no acompanhamento. Os valores podem ser configurados.</p></div></div>
    <div class="p27-metas">
      ${Object.entries(labels).map(([key,name])=>`<label><span>${name}</span><div><input type="number" min="1" max="150" step="0.5" value="${Number(conf.metas[key])}" onchange="ignisPlanMetaChange('${key}',this.value)"><em>%</em></div></label>`).join('')}
      <label class="p27-upper"><span>Limite superior</span><div><input type="number" min="101" max="200" step="0.5" value="${Number(conf.limiteSuperior)}" onchange="ignisPlanUpperChange(this.value)"><em>%</em></div></label>
    </div>
  </div>
  <div class="p27-panel"><div class="p27-panel-head"><div><strong>Acompanhamento por veículo</strong>
    <p>Resumo de cada veículo. Consulte detalhes, prazos e histórico completo na aba Ocorrências.</p></div></div>
    ${filterMarkup}
    <div class="p27-results-count">${seen.length} veículo(s) encontrado(s)</div>
    <div class="p27-table-wrap"><table class="p27-table"><thead><tr>
      <th>Placa / operação</th><th>Grupo</th><th>Real / meta</th><th>Eficiência</th>
      <th>Faixa de referência</th><th>Ocorrências</th><th>Ações</th></tr></thead><tbody>
      ${seen.length?seen.map(x=>{
        const total=x.ocorrencias.length,pendentes=x.ocorrencias.filter(t=>ignisPlanActionState(t)!=='realizada').length,
          vencidos=x.ocorrencias.filter(ignisPlanOverdue).length,ef=x.eficiencia===null?'—':format(x.eficiencia)+'%',
          id=ignisPlanSafeParam(x.placa);
        return `<tr><td><strong>${ignisPlanEsc(x.placa)}</strong><small>${ignisPlanEsc(x.operacao||'Sem operação')}</small></td>
          <td>${labels[x.grupo]||ignisPlanEsc(x.grupo)}</td>
          <td>${x.semDados?'Sem dados no período':`${format(x.media)} / ${x.meta>0?format(x.meta):'—'} ${x.unidade}`}
          <small>${x.semDados?'':format(x.atividade)+' '+x.atividadeUnidade+' no período'}</small></td>
          <td><strong class="${x.abaixo?'p27-bad':x.acima?'p27-high':'p27-good'}">${ef}</strong>
            ${x.abaixo?'<small class="p27-bad">Abaixo da meta</small>':x.acima?'<small class="p27-high">Acima do limite</small>':''}</td>
          <td>${format(x.limite)}% a ${format(x.limiteSuperior)}%</td>
          <td>${ignisPlanCompactCaseSummary(x.placa,x.grupo,historyByPlate.get(x.grupo+'|'+String(x.placa).toUpperCase())||[])}</td>
          <td><div class="p27-actions"><button class="p27-action" onclick="ignisPlanOpen('${id}','${x.grupo}','','${caseMonth}')">Nova ocorrência</button></div></td></tr>`;
      }).join(''):`<tr><td colspan="7" class="p27-empty">${list.length?'Nenhum veículo corresponde aos filtros.':'Nenhum dado de abastecimento encontrado no período selecionado. Ajuste as datas ou importe relatórios.'}</td></tr>`}
    </tbody></table></div>
  </div>
  `;
}

function ignisPlanSearch(v){
  window._ignisPlanQuery=String(v||'');
  const root=document.getElementById('page-planejamento');
  if(!root)return;
  const caret=document.getElementById('p27-search')?.selectionStart??0;
  ignisPlanRender();
  const field=document.getElementById('p27-search');if(field){field.focus();field.setSelectionRange(Math.min(caret,field.value.length),Math.min(caret,field.value.length));}
}

function ignisPlanModalRoot(){
  let root=document.getElementById('p27-editor-root');
  if(!root){root=document.createElement('div');root.id='p27-editor-root';}
  if(root.parentElement!==document.body&&typeof document.body?.appendChild==='function')document.body.appendChild(root);
  return root;
}
function ignisPlanClose(){
  const root=document.getElementById('p27-editor-root');
  if(root){if(typeof root.remove==='function')root.remove();else root.innerHTML='';}
  document.body?.classList.remove('p27-modal-open');
}

function ignisPlanShowOverdue(){
  const root=ignisPlanModalRoot();
  const empilhadeiras=ignisPlanEmpilhadeiraPlates();
  const entries=ignisPlanConfig().tratativas.filter(t=>
    !empilhadeiras.has(String(t?.placa||'').trim().toUpperCase())&&ignisPlanOverdue(t))
    .sort((a,b)=>String(a.prazo||'').localeCompare(String(b.prazo||'')));
  root.innerHTML=`<div class="p27-backdrop" onclick="if(event.target===this)ignisPlanClose()">
   <section class="p27-editor p27-wide" role="dialog" aria-modal="true" aria-label="Prazos vencidos">
    <div class="p27-editor-head"><div><strong>Prazos vencidos</strong><small>Todos os períodos · ações ainda não realizadas</small></div>
      <button type="button" onclick="ignisPlanClose()" aria-label="Fechar">×</button></div>
    <div class="p27-case-list">${entries.length?entries.map(t=>`
      <div class="p27-case-item p27-overdue-item">
        <div><strong>${ignisPlanEsc(t.placa)} · ${ignisPlanEsc(ignisPlanCauseName(t))}</strong>
          <small>${ignisPlanEsc(t.mes)} · ${ignisPlanEsc(t.responsavel||'Sem responsável')} · Venceu em ${ignisPlanFmtDate(t.prazo)}</small></div>
        <button class="p27-action" onclick="ignisPlanOpen('${ignisPlanSafeParam(t.placa)}','${ignisPlanSafeParam(t.grupo)}','${ignisPlanSafeParam(t.id)}','${ignisPlanSafeParam(t.mes)}')">Tratar</button>
      </div>`).join(''):'<div class="p27-empty">Nenhum prazo vencido.</div>'}</div>
    <div class="p27-editor-actions"><button class="p27-action p27-secondary" type="button" onclick="ignisPlanClose()">Fechar</button></div>
   </section></div>`;
  document.body?.classList.add('p27-modal-open');
}

function ignisPlanList(encoded,grupo,period){
  const placa=decodeURIComponent(encoded),mes=decodeURIComponent(period||window._ignisPlanMonth);
  const records=ignisPlanCases(mes,grupo,placa);
  const root=ignisPlanModalRoot();
  root.innerHTML=`<div class="p27-backdrop" onclick="if(event.target===this)ignisPlanClose()">
    <section class="p27-editor p27-wide" role="dialog" aria-modal="true" aria-label="Ocorrências por veículo">
      <div class="p27-editor-head"><div><strong>${ignisPlanEsc(placa)} · Histórico de ocorrências</strong>
      <small>Histórico completo · ${records.length} ocorrência(s)</small></div>
      <button type="button" onclick="ignisPlanClose()" aria-label="Fechar">×</button></div>
      <div class="p27-case-list">${records.map(t=>`
        <article class="p27-case-card">
          <div class="p27-case-heading"><div><strong>${ignisPlanEsc(ignisPlanCauseName(t))}</strong>
            <small>Responsável: ${ignisPlanEsc(t.responsavel||'Não informado')}</small></div>
            <button class="p27-action" type="button" onclick="ignisPlanOpen('${ignisPlanSafeParam(placa)}','${grupo}','${ignisPlanSafeParam(t.id)}','${mes}')">Editar</button></div>
          <div class="p27-case-badges"><span class="p27-pill">${ignisPlanEsc(ignisPlanRegisterState(t))}</span>
            <span class="p27-pill ${ignisPlanActionState(t)==='realizada'?'p27-done':ignisPlanOverdue(t)?'p27-urgent':'p27-active'}">
              Ação ${ignisPlanEsc(ignisPlanActionState(t))}</span></div>
          <p>${ignisPlanEsc(t.descricaoCausa||t.observacao||'Sem descrição detalhada')}</p>
          <p><strong>Ação corretiva:</strong> ${ignisPlanEsc(t.acaoCorretiva||'Não especificada')}</p>
          ${t.diagnosticoConclusao?`<p style="white-space:pre-wrap;overflow-wrap:anywhere"><strong>Diagnóstico / tratativa realizada:</strong> ${ignisPlanEsc(t.diagnosticoConclusao)}</p>`:''}
          <p><strong>Prazo:</strong> ${ignisPlanFmtDate(t.prazo)} ${ignisPlanOverdue(t)?' · PRAZO VENCIDO':''}</p>
          <details class="p27-history"><summary>Histórico de atualizações (${Array.isArray(t.historico)?t.historico.length:0})</summary>
            ${ignisPlanHistory(t)}</details>
        </article>`).join('')}</div>
      <div class="p27-editor-actions"><button type="button" class="p27-action p27-secondary" onclick="ignisPlanClose()">Fechar</button>
        <button type="button" class="p27-action" onclick="ignisPlanOpen('${ignisPlanSafeParam(placa)}','${grupo}','','${mes}')">Nova ocorrência</button></div>
    </section></div>`;
  document.body?.classList.add('p27-modal-open');
}

function ignisPlanFields(){
  const frm=document.querySelector('#p27-editor-root .p27-editor form, #p27-editor-root form.p27-editor');
  if(!frm)return;
  const categoria=frm.querySelector('[name="categoria"]')?.value||'';
  const acao=frm.querySelector('[name="acaoRealizada"]')?.value||'';
  const desc=frm.querySelector('[data-p27-description]');
  const question=frm.querySelector('[data-p27-action-question]');
  const proposal=frm.querySelector('[data-p27-proposed-action]');
  const info={
    'Problema mecânico':['Descreva o problema identificado *','O problema mecânico foi resolvido? *','Ação para corrigir o problema *'],
    'Dirigibilidade':['Descreva a necessidade de reciclagem *','A reciclagem do motorista/operador foi realizada? *','Treinamento ou reciclagem prevista *'],
    'Parâmetro':['Justificativa para alteração do parâmetro *','O parâmetro de consumo já foi alterado? *','Alteração de parâmetro proposta *'],
    'Outro':['Descreva o problema específico *','Esse problema já foi resolvido? *','Ação corretiva para o problema *']
  };
  const fields=info[categoria];
  const other=frm.querySelector('[data-p27-other-cause]');
  if(other){
    other.hidden=categoria!=='Outro';
    const input=other.querySelector('input');
    if(input){input.required=categoria==='Outro';input.disabled=categoria!=='Outro';}
  }
  if(desc)desc.textContent=fields?.[0]||'Descrição da causa *';
  if(question)question.textContent=fields?.[1]||'A ação corretiva foi realizada? *';
  if(proposal)proposal.textContent=fields?.[2]||'Ação corretiva planejada *';
  const due=frm.querySelector('[data-p27-deadline]'),done=frm.querySelector('[data-p27-action-date]');
  if(due){due.hidden=acao!=='nao';const input=due.querySelector('input');if(input)input.required=acao==='nao';}
  if(done){done.hidden=acao!=='sim';const input=done.querySelector('input');if(input)input.required=acao==='sim';}
  const diagnostic=frm.querySelector('[data-p27-diagnostic]');
  if(diagnostic){diagnostic.hidden=acao!=='sim';const input=diagnostic.querySelector('textarea');if(input){input.disabled=acao!=='sim';input.required=acao==='sim'&&diagnostic.dataset.required==='true';}}
  const warning=frm.querySelector('[data-p27-status-note]');
  if(warning)warning.textContent=acao==='sim'?'Ação informada como realizada. Guarde a data e evidência da conclusão.':
   acao==='nao'?'Ação pendente: informe o prazo obrigatório, mesmo que o registro esteja concluído.':
   'Informe se o problema foi resolvido, se a reciclagem ocorreu ou se o parâmetro foi alterado.';
}

function ignisPlanOpen(encoded,grupo,caseEncoded='',period=''){
  const placa=decodeURIComponent(encoded),mes=decodeURIComponent(period||window._ignisPlanMonth);
  const caseId=caseEncoded?decodeURIComponent(caseEncoded):'';
  const conf=ignisPlanConfig(),original=caseId?conf.tratativas.find(t=>t.id===caseId):null;
  if(caseId&&!original){showToast('Esta ocorrência não foi encontrada. Atualize a aba.','error');return;}
  const old=original||{},root=ignisPlanModalRoot();
  const readOnly=!!original&&!ignisPlanCanEdit(original);
  const known=['Problema mecânico','Dirigibilidade','Parâmetro','Outro'];
  const categoria=known.includes(old.categoria)?old.categoria:'';
  const action=ignisPlanActionState(old);
  const actionValue=action==='realizada'?'sim':action==='pendente'?'nao':'';
  const current=ignisPlanSummary(mes).find(x=>x.grupo===grupo&&x.placa===placa);
  const efficiency=Number.isFinite(current?.eficiencia)?current.eficiencia.toFixed(1)+'%':'sem apuração no mês';
  root.innerHTML=`<div class="p27-backdrop" onclick="if(event.target===this)ignisPlanClose()">
    <form class="p27-editor p27-wide" role="dialog" aria-modal="true" aria-label="${original?'Editar':'Registrar'} ocorrência"
      onsubmit="ignisPlanSubmit(event,'${ignisPlanSafeParam(placa)}','${grupo}','${ignisPlanSafeParam(caseId)}','${ignisPlanSafeParam(mes)}')">
      <div class="p27-editor-head"><div><strong>${original?'Editar ocorrência':'Nova ocorrência'} · ${ignisPlanEsc(placa)}</strong>
        <small>${ignisPlanMonthLabel(mes)} · eficiência ${efficiency}</small></div>
        <button type="button" onclick="ignisPlanClose()" aria-label="Fechar">×</button></div>
      ${original&&!categoria?`<p class="p27-legacy-note">Categoria anterior: ${ignisPlanEsc(old.categoria||'Não informada')}. Reclassifique para uma das causas disponíveis. O texto antigo será preservado.</p>`:''}
      <label>Causa identificada *
        <select name="categoria" required onchange="ignisPlanFields()">
          <option value="">Selecione uma causa</option>
          ${known.map(x=>`<option value="${x}" ${categoria===x?'selected':''}>${x}</option>`).join('')}
        </select></label>
      <label data-p27-other-cause hidden>Especifique a outra causa *
        <input name="categoriaOutro" maxlength="120" value="${ignisPlanEsc(old.categoriaOutro||'')}"
          placeholder="Ex.: falha de abastecimento, condição operacional..." autocomplete="off"></label>
      <label><span data-p27-description>Descrição da causa *</span>
        <textarea name="descricaoCausa" maxlength="1500" rows="3" required placeholder="Registre as evidências e a causa identificada">${ignisPlanEsc(old.descricaoCausa||old.observacao||'')}</textarea></label>
      <label><span data-p27-proposed-action>Ação corretiva planejada *</span>
        <textarea name="acaoCorretiva" maxlength="1200" rows="3" required placeholder="O que será feito para corrigir o desvio?">${ignisPlanEsc(old.acaoCorretiva||'')}</textarea></label>
      <div class="p27-form-grid">
        <label>Responsável pela tratativa *<input name="responsavel" maxlength="120" required value="${ignisPlanEsc(old.responsavel||'')}" placeholder="Instrutor / responsável"></label>
        <label><span data-p27-action-question>A ação corretiva foi realizada? *</span>
          <select name="acaoRealizada" required onchange="ignisPlanFields()">
            <option value="">Selecione</option><option value="sim" ${actionValue==='sim'?'selected':''}>Sim</option>
            <option value="nao" ${actionValue==='nao'?'selected':''}>Não, pendente</option>
          </select></label>
      </div>
      <div class="p27-form-grid">
        <label data-p27-deadline hidden>Prazo previsto para resolução *
          <input type="date" name="prazo" value="${ignisPlanEsc(old.prazo||'')}"></label>
        <label data-p27-action-date hidden>Data em que a ação foi realizada *
          <input type="date" name="dataAcao" value="${ignisPlanEsc(old.dataAcao||ignisPlanLocalDate())}"></label>
        <label>Situação do registro
          <select name="statusRegistro">
            ${['Registrada','Em acompanhamento','Concluída'].map(v=>`<option value="${v}" ${ignisPlanRegisterState(old)===v?'selected':''}>${v}</option>`).join('')}
          </select></label>
      </div>
      <label data-p27-diagnostic data-required="${action!=='realizada'||!!old.diagnosticoConclusao}" hidden>Diagnóstico / tratativa realizada
        <textarea name="diagnosticoConclusao" rows="4" maxlength="1500" placeholder="Informe a causa confirmada, a intervenção realizada e o acompanhamento posterior.">${ignisPlanEsc(old.diagnosticoConclusao||'')}</textarea></label>
      <p class="p27-action-note" data-p27-status-note></p>
      <label>Observações adicionais (opcional)
        <textarea name="observacao" rows="3" maxlength="1500" placeholder="Retornos do instrutor, evidências, novas orientações...">${ignisPlanEsc(old.observacao||'')}</textarea></label>
      ${original?`<details class="p27-history"><summary>Histórico de atualizações (${Array.isArray(old.historico)?old.historico.length:0})</summary>
        ${ignisPlanHistory(old)}</details>`:''}
      ${readOnly?'<p class="p27-legacy-note">Somente leitura. Você não possui permissão para editar esta ocorrência.</p>':''}
      <div id="p27-save-state" class="p27-save-state" role="status" aria-live="polite"></div>
      <div class="p27-editor-actions">
        <button type="button" class="p27-action p27-secondary" onclick="ignisPlanClose()">Cancelar</button>
        <button type="submit" class="p27-action" id="p27-save-btn" ${readOnly?'disabled':''}>Salvar ocorrência</button></div>
    </form></div>`;
  document.body?.classList.add('p27-modal-open');
  ignisPlanFields();
}

async function ignisPlanSubmit(ev,encoded,grupo,caseEncoded='',period=''){
  ev.preventDefault();
  const f=ev.currentTarget,form=new FormData(f),placa=decodeURIComponent(encoded),mes=decodeURIComponent(period||window._ignisPlanMonth);
  const conf=ignisPlanConfig(),id=caseEncoded?decodeURIComponent(caseEncoded):`${mes}|${grupo}|${placa}|${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
  const idx=conf.tratativas.findIndex(t=>t.id===id),old=idx>=0?conf.tratativas[idx]:null;
  if(caseEncoded&&!old){showToast('Ocorrência não encontrada.','error');return;}
  if(old&&!ignisPlanCanEdit(old)){showToast('Você não possui autorização para editar esta ocorrência.','error');return;}
  const before=JSON.stringify(conf.tratativas),now=new Date().toISOString();
  const categoria=String(form.get('categoria')||''),acao=String(form.get('acaoRealizada')||'');
  const categoriaOutro=categoria==='Outro'?String(form.get('categoriaOutro')||'').trim():'';
  const responsavel=String(form.get('responsavel')||'').trim(),prazo=String(form.get('prazo')||''),dataAcao=String(form.get('dataAcao')||'');
  const descricaoCausa=String(form.get('descricaoCausa')||'').trim(),acaoCorretiva=String(form.get('acaoCorretiva')||'').trim();
  if(!['Problema mecânico','Dirigibilidade','Parâmetro','Outro'].includes(categoria)||!descricaoCausa||!acaoCorretiva||!responsavel||!['sim','nao'].includes(acao)){
    showToast('Preencha a causa, descrição, ação, responsável e confirmação.','error');return;
  }
  if(categoria==='Outro'&&(categoriaOutro.length<3||categoriaOutro.length>120)){
    showToast('Especifique a outra causa com pelo menos 3 caracteres.','error');return;
  }
  if(acao==='nao'&&!/^\d{4}-\d{2}-\d{2}$/.test(prazo)){showToast('Defina o prazo para a ação pendente.','error');return;}
  if(acao==='sim'&&!/^\d{4}-\d{2}-\d{2}$/.test(dataAcao)){showToast('Informe a data em que a ação foi realizada.','error');return;}
  const current=ignisPlanSummary(mes).find(x=>x.grupo===grupo&&x.placa===placa);
  const diagnosticoConclusao=acao==='sim'?String(form.get('diagnosticoConclusao')||'').trim():'';
  if(acao==='sim'&&(((ignisPlanActionState(old)!=='realizada'||!!old?.diagnosticoConclusao)&&!diagnosticoConclusao)||diagnosticoConclusao.length>1500)){
    showToast('Informe o diagnóstico da conclusão (até 1500 caracteres).','error');return;
  }
  const author=String(window._authUser?.nome||window._authUser?.id||'Usuário autenticado');
  const next={...old,id,placa,mes,grupo,
    operacao:old?.operacao||current?.operacao||'',categoria,categoriaOutro,descricaoCausa,acaoCorretiva,
    acaoRealizada:acao==='sim',responsavel,prazo:acao==='nao'?prazo:(old?.prazo||''),
    diagnosticoConclusao,
    dataAcao:acao==='sim'?dataAcao:'',
    statusRegistro:String(form.get('statusRegistro')||'Registrada'),
    observacao:String(form.get('observacao')||'').trim(),
    eficienciaNoRegistro:old?.eficienciaNoRegistro??current?.eficiencia??null,
    metaNoRegistro:old?.metaNoRegistro??current?.meta??null,
    criadoEm:old?.criadoEm||now,atualizadoEm:now,atualizadoPor:author,
    historico:Array.isArray(old?.historico)?old.historico.slice():[]};
  next.status=next.statusRegistro==='Concluída'?'Concluído':next.statusRegistro==='Em acompanhamento'?'Em andamento':'Pendente';
  const differences=ignisPlanChangeRecord(old,next);
  if(!old||differences.length){
    next.historico.push({id:now+'-'+Math.random().toString(36).slice(2,8),quando:now,autor:author,
      tipo:old?'Atualização da ocorrência':'Abertura da ocorrência',alteracoes:differences});
  }
  if(idx>=0)conf.tratativas[idx]=next;else conf.tratativas.push(next);
  const btn=f.querySelector('#p27-save-btn'),note=f.querySelector('#p27-save-state');if(btn)btn.disabled=true;
  if(note)note.textContent='Confirmando no Firebase...';
  try{
    const ok=await ignisPlanPersistCases(JSON.parse(before),conf);
    if(!ok)throw new Error(window._lastFirebaseSaveError||'A gravação não foi confirmada pelo Firebase.');
    ignisPlanClose();
    ignisPlanRender();
    showToast('Ocorrência salva e histórico atualizado.','success');
  }catch(err){
    conf.tratativas=JSON.parse(before);
    if(btn)btn.disabled=false;
    if(note)note.textContent='Salvamento não confirmado: '+String(err.message||err);
    showToast('A ocorrência não foi confirmada na nuvem.','error');
  }
}

async function ignisPlanMetaChange(grupo,value){
  const num=Number(value);if(!Number.isFinite(num)||num<1||num>150){showToast('Informe um percentual entre 1 e 150.','error');ignisPlanRender();return;}
  const c=ignisPlanConfig(),before=c.metas[grupo];c.metas[grupo]=num;
  if(!c.metasRevisadas||typeof c.metasRevisadas!=='object')c.metasRevisadas={};
  const oldStamp=c.metasRevisadas[grupo];c.metasRevisadas[grupo]=new Date().toISOString();
  try{const ok=await saveState({mode:'light',keys:['planejamento2027'],immediate:true});if(!ok)throw new Error('Firebase não confirmou a alteração.');showToast('Limite de performance atualizado.','success');}
  catch(e){c.metas[grupo]=before;if(oldStamp)c.metasRevisadas[grupo]=oldStamp;else delete c.metasRevisadas[grupo];showToast('Não foi possível confirmar a meta na nuvem.','error');}
  ignisPlanRender();
}

async function ignisPlanUpperChange(value){
  const n=Number(value);
  if(!Number.isFinite(n)||n<=100||n>200){showToast('O limite superior precisa ser maior que 100% e no máximo 200%.','error');ignisPlanRender();return;}
  const c=ignisPlanConfig(),old=Number(c.limiteSuperior);
  c.limiteSuperior=n;
  try{
    const ok=await saveState({mode:'light',keys:['planejamento2027'],immediate:true});
    if(!ok)throw new Error('Firebase não confirmou a alteração.');
    showToast('Limite superior atualizado.','success');
  }catch(e){c.limiteSuperior=old;showToast('Não foi possível confirmar o limite superior na nuvem.','error');}
  ignisPlanRender();
}

window.addEventListener('ignis:data-ready',()=>{if(document.getElementById('page-planejamento')?.classList.contains('active'))ignisPlanRender();});
