/* IGNIS: diagnóstico somente leitura da fotografia atual; não reconstrói versões históricas. */
(function(root){
'use strict';
const DAY=86400000, LIMIT=Object.freeze({pesada:90,leve:93,maquinas:95});
function day(v){
  let s=String(v??'').trim(),m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if(m)s=m[3]+'-'+m[2]+'-'+m[1];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;
  const t=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t/DAY:null;
}
function group(r){const t=String(r?.tipoIgnis||'').trim().toLowerCase();return ['maquina','trator'].includes(t)?'maquinas':t==='pesada'||t==='leve'?t:'';}
function forklift(r){return /^EMP/i.test(String(r?.placa||''))||/empilhadeira|moffett/i.test([r?.tipoIgnis,r?.tipo,r?.modelo,r?.categoria].join(' '));}
function metrics(pairs,key){
  let tp=0,fp=0,tn=0,fn=0;
  for(const p of pairs){if(p[key]){if(p.actual)tp++;else fp++;}else if(p.actual)fn++;else tn++;}
  return {n:pairs.length,tp,fp,tn,fn,precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null};
}
function audit(input,today){
  const now=day(today);if(now===null)throw Error('Data de referência inválida');
  const rows=Array.isArray(input.abastecimentos)?input.abastecimentos:[], periods=input.semanas||{};
  const c={total:rows.length,periods:Object.keys(periods).length,missingPeriod:0,invalidDates:0,nonWeekly:0,missingImport:0,excludedForklift:0,invalidGroup:0,invalidValues:0,missingMeta:0,mixedOperationOrFuel:0,acceptedRecords:0,overlapOrDuplicate:0,usableWeeks:0,assets:0,pairs:0,lateOrMissingHistory:0,unknownVersion:0};
  const forklifts=new Set();
  for(const r of rows.concat(Array.isArray(input.maquinas)?input.maquinas:[]))if(forklift(r))forklifts.add(String(r?.placa||'').trim().toUpperCase());
  const buckets=new Map(), blocked=new Set();
  for(const r of rows){
    const plate=String(r?.placa||'').trim().toUpperCase();
    if(forklifts.has(plate)){c.excludedForklift++;continue;}
    const p=periods[r?.periodoId];
    if(!p){c.missingPeriod++;continue;}
    const start=day(p.dataIni),end=day(p.dataFim),event=day(r.data);
    if(start===null||end===null||event===null||event<start||event>end||end<start||end>=now){c.invalidDates++;continue;}
    if(end-start!==6){c.nonWeekly++;continue;}
    const key=plate+'|'+start;
    const imported=day(p.importedAt);
    if(imported===null||imported<end||imported>now){c.missingImport++;blocked.add(key);continue;}
    const g=group(r);
    if(!plate||!g){c.invalidGroup++;blocked.add(key);continue;}
    const l=Number(r.litros),h=Number(r.horas),m=Number(r.metaIdeal);
    if(!Number.isFinite(l)||!Number.isFinite(h)||l<=0||h<=0){c.invalidValues++;blocked.add(key);continue;}
    if(!Number.isFinite(m)||m<=0){c.missingMeta++;blocked.add(key);continue;}
    const op=String(r.operacao||'').trim().toUpperCase(),fuel=String(r.combustivel||'').trim().toUpperCase();
    if(!op||r.operacaoMista===true||fuel==='MISTO'){c.mixedOperationOrFuel++;blocked.add(key);continue;}
    const old=buckets.get(key);
    // Multiple rows for a plate/week can be disjoint complements, duplicated imports
    // or different operations. Without interval provenance, exclude instead of summing.
    if(old){c.overlapOrDuplicate++;blocked.add(key);continue;}
    const efficiency=100*(g==='maquinas'?m/(l/h):(h/l)/m);
    if(!Number.isFinite(efficiency)||efficiency<=0){c.invalidValues++;blocked.add(key);continue;}
    buckets.set(key,{plate,start,end,imported,g,op,fuel,efficiency});c.acceptedRecords++;
  }
  const byPlate=new Map();
  for(const [key,b] of buckets)if(!blocked.has(key)){
    if(!byPlate.has(b.plate))byPlate.set(b.plate,[]);
    byPlate.get(b.plate).push(b);
  }
  const pairs=[];
  for(const arr of byPlate.values()){
    arr.sort((a,b)=>a.start-b.start);
    const overlap=new Set();
    for(let i=1;i<arr.length;i++)if(arr[i].start<=arr[i-1].end){overlap.add(arr[i]);overlap.add(arr[i-1]);}
    c.overlapOrDuplicate+=overlap.size;
    const valid=arr.filter(b=>!overlap.has(b));c.usableWeeks+=valid.length;if(valid.length)c.assets++;
    const map=new Map(valid.map(b=>[b.start,b]));
    for(const target of valid){
      // Forecast the full week T..T+6, at T-1. Two older full weeks
      // with a one-week buffer for imports. Never treat period start as a daily observation.
      const recent=map.get(target.start-14),prior=map.get(target.start-21),cut=target.start-1;
      if(!recent||!prior||recent.imported>cut||prior.imported>cut||
        [recent,prior].some(x=>x.g!==target.g||x.op!==target.op||x.fuel!==target.fuel)){
        c.lateOrMissingHistory++;continue;
      }
      const limit=LIMIT[target.g];
      pairs.push({actual:target.efficiency<limit,persistence:recent.efficiency<limit,trend:recent.efficiency+(recent.efficiency-prior.efficiency)<limit});
    }
  }
  c.pairs=pairs.length;c.unknownVersion=c.usableWeeks;
  return {source:'current_snapshot_only',historicallyVerified:false,counts:c,metrics:{persistence:metrics(pairs,'persistence'),trend:metrics(pairs,'trend')}};
}
root.ignisAuditRealHistory=audit;
root.ignisRunRealHistoryAudit=function(){
  const out=document.getElementById('predictive-audit-result'),btn=document.getElementById('predictive-audit-button');
  if(!out||!btn)return;
  if(root._authUser?.role!=='adm'||root._dadosCarregados!==true||root._ignisSyncConflict||root._ignisMaintenanceState?.active){out.textContent='Análise indisponível: confirme a sincronização e a sessão ADM Master.';return;}
  btn.disabled=true;out.textContent='Analisando os períodos em memória…';
  setTimeout(()=>{
    try{
      if(root._authUser?.role!=='adm'||root._dadosCarregados!==true||root._ignisSyncConflict||root._ignisMaintenanceState?.active)throw Error('Sessão ou sincronização indisponível');
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const r=audit(state,today),c=r.counts,fmt=n=>n.toLocaleString('pt-BR'),pct=x=>x===null?'N/D':(x*100).toFixed(1).replace('.',',')+'%';
      const lines=['Fotografia atual • diagnóstico local, não validação histórica definitiva',
        'Registros analisados: '+fmt(c.total)+' | Períodos: '+fmt(c.periods),
        'Equipamentos com semanas utilizáveis: '+fmt(c.assets)+' | Semanas por equipamento: '+fmt(c.usableWeeks),
        'Sem período: '+fmt(c.missingPeriod)+' | Datas inválidas/incompletas: '+fmt(c.invalidDates)+' | Períodos fora de 7 dias: '+fmt(c.nonWeekly),
        'Importação sem data válida: '+fmt(c.missingImport)+' | Empilhadeiras: '+fmt(c.excludedForklift)+' | Sem categoria: '+fmt(c.invalidGroup),
        'Sem meta histórica: '+fmt(c.missingMeta)+' | Valores inválidos: '+fmt(c.invalidValues)+' | Operação/combustível incompatível: '+fmt(c.mixedOperationOrFuel),
        'Duplicidades ou sobreposições: '+fmt(c.overlapOrDuplicate)+' | Sem duas semanas anteriores utilizáveis: '+fmt(c.lateOrMissingHistory),
        'Casos retrospectivos elegíveis: '+fmt(c.pairs)];
      for(const [name,m] of Object.entries(r.metrics))lines.push((name==='trend'?'Tendência':'Persistência')+': precisão '+pct(m.precision)+' | detecção '+pct(m.recall)+' | n='+fmt(m.n));
      if(typeof root.ignisEvaluateRealModels==='function'){
        const v=root.ignisEvaluateRealModels(state,today),q=v.counts;
        lines.push('', 'COMPARATIVO LOCAL • PERÍODOS FLEXÍVEIS', 'Períodos aproveitados: '+fmt(q.usable)+' | Duração diferente de 7 dias: '+fmt(q.variable)+' | Casos de previsão semanal: '+fmt(q.cases), 'Sem histórico compatível: '+fmt(q.missingHistory)+' | Mudança de operação/categoria/combustível: '+fmt(q.changed));
        if(v.split)lines.push('Treino: '+fmt(v.split.train)+' | Ajuste: '+fmt(v.split.calibration)+' | Teste: '+fmt(v.split.test)+' | Excluídos por disponibilidade: '+fmt(v.split.excluded)+' | Início do teste: '+v.split.testStart);
        if(v.status==='preliminary'){
          const names={persistence:'Persistência',trend:'Tendência',logisticDefault:'Regressão logística (50%)',logisticAdjusted:'Regressão logística (limiar ajustado '+pct(v.threshold)+')'};
          for(const [key,m] of Object.entries(v.metrics))lines.push(names[key]+': precisão '+pct(m.precision)+' | detecção '+pct(m.recall)+' | acurácia '+pct(m.accuracy)+' | n='+fmt(m.n)+' | TP '+fmt(m.tp)+' FP '+fmt(m.fp)+' FN '+fmt(m.fn)+' TN '+fmt(m.tn));
          lines.push('Meta de precisão atingida no ajuste anterior: '+(v.calibrationGate?'sim':'não')+'. Teste separado por data.');
          if(v.development){
            const d=v.development,fmtM=m=>'precisão '+pct(m.precision)+' | detecção '+pct(m.recall)+' | TP '+fmt(m.tp)+' FP '+fmt(m.fp)+' FN '+fmt(m.fn)+' TN '+fmt(m.tn);
            lines.push('', 'MODELOS V3 • AJUSTE DO DESEQUILÍBRIO', 'Baixa eficiência no treino: '+pct(d.prevalence.train)+' | Ajuste: '+pct(d.prevalence.calibration)+' | Teste: '+pct(d.prevalence.test));
            lines.push('Regressão com limiar otimizado: '+fmtM(d.metrics.standard)+' | Limiar '+pct(d.standard.threshold)+' | AUC '+pct(d.ranking.standard.auc)+' | AP '+pct(d.ranking.standard.averagePrecision));
            lines.push('Regressão balanceada + histórico: '+fmtM(d.metrics.balanced)+' | Limiar '+pct(d.balanced.threshold)+' | AUC '+pct(d.ranking.balanced.auc)+' | AP '+pct(d.ranking.balanced.averagePrecision));
            lines.push('Modelo selecionado apenas no ajuste: '+(d.selected==='balanced'?'Balanceado':'Regressão padrão')+' | '+fmtM(d.metrics.selected));
            lines.push('Critério: precisão >=75% no ajuste; se nenhum limiar atingir, maior F1 no ajuste (não homologado). Escores balanceados não são probabilidades calibradas. A janela de teste já foi consultada na versão anterior: resultado exploratório, exige nova validação prospectiva.');
          }
        }else lines.push('Histórico insuficiente para treino, ajuste e teste temporal independentes. Nenhuma métrica de regressão gerada.');
        lines.push('Períodos de até 31 dias são usados como antecedentes, sem repartir artificialmente os totais em dias. Alvo: semana de 7 dias. A avaliação continua retrospectiva sobre a fotografia atual; não comprova disponibilidade histórica real.');
      }
      lines.push('Limites experimentais: pesada 90%, leve 93%, máquinas 95%. Apenas semanas fechadas e metas históricas do registro. A data de importação é a do período atual e pode refletir reimportações; não comprova qual versão existia no passado. O Kumo ainda não é executado sobre esta base. Nenhum dado foi enviado ou gravado.');
      out.textContent=lines.join('\n');
    }catch(e){out.textContent='Não foi possível concluir o diagnóstico local. Nenhum registro foi alterado.';}
    finally{btn.disabled=false;}
  },0);
};
})(typeof window==='undefined'?globalThis:window);
