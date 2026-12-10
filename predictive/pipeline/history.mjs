// Fase 03: transformador offline. Não contém SDK, URL ou acesso ao banco.
export const MAX_CHUNKS=800;
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function fail(message){throw new Error(message);}
function series(docs,prefix,version,count){
  if(!Number.isInteger(count)||count<0||count>MAX_CHUNKS||(count>0&&(typeof version!=='string'||!version)))fail('Manifesto inválido: '+prefix);
  const rows=[];
  for(let i=0;i<count;i++){
    const d=docs.get(prefix+'_'+version+'_'+i);
    if(!d||d.version!==version||d.chunk!==i||!Array.isArray(d.registros))fail('Chunk ausente ou inconsistente: '+prefix+' '+i);
    for(const row of d.registros) rows.push(row);
  }
  return rows;
}
export function reconstruct(snapshot){
  if(snapshot?.source!=='synthetic'||!(snapshot.docs instanceof Map))fail('Somente snapshots sintéticos são permitidos nesta fase.');
  const d=snapshot.docs.get('dados_v4');
  if(!d||d._storageVersion!==4||!Number.isInteger(d._abastCount)||d._abastCount<0)fail('Manifesto v4 obrigatório.');
  const buckets=new Map(),loose=[];
  function append(r){
    if(!r||typeof r!=='object')fail('Registro inválido no chunk.');
    const id=String(r.periodoId||'');
    if(!id){loose.push(r);return;}
    if(!buckets.has(id))buckets.set(id,[]);
    buckets.get(id).push(r);
  }
  series(snapshot.docs,'v4_abast',d._abastVersion,d._abastChunks).forEach(append);
  if(d._abastPatches!==undefined&&!Array.isArray(d._abastPatches))fail('Lista de patches inválida.');
  for(const patch of d._abastPatches||[]){
    if(!patch||typeof patch.removed!=='string')fail('Patch inválido.');
    patch.removed.split('|').filter(Boolean).forEach(id=>buckets.delete(id));
    series(snapshot.docs,'v4_abpatch',patch.version,patch.chunks).forEach(append);
  }
  const rows=[...loose,...Array.from(buckets.values()).flat()];
  if(rows.length!==d._abastCount)fail('Contagem divergente do manifesto.');
  const assets=series(snapshot.docs,'v4_maq',d._maqVersion,d._maqChunks);
  return {source:'synthetic',rows,assets};
}
export function prepare(history,cutoff){
  if(history?.source!=='synthetic'||!Array.isArray(history.rows)||!validDate(cutoff))fail('Histórico sintético e data de corte válidos são obrigatórios.');
  const accepted=[],rejected=[],seen=new Set();
  const reject=(index,reason)=>rejected.push({index,reason});
  for(const [i,r] of history.rows.entries()){
    if(!r||typeof r.id!=='string'||!r.id.startsWith('SIM-')||typeof r.placa!=='string'||!/^SIM-[PLM][0-9]{2}$/.test(r.placa)){reject(i,'identificador_invalido');continue;}
    if(seen.has(r.id))fail('Identificador de evento duplicado: '+r.id);
    seen.add(r.id);
    if(!validDate(r.data)||!validDate(r.availableAt)||r.availableAt<r.data){reject(i,'disponibilidade_temporal_desconhecida');continue;}
    if(r.data>cutoff||r.availableAt>cutoff){reject(i,'posterior_ao_corte');continue;}
    if(!['pesada','leve','maquinas'].includes(r.grupo)){reject(i,'categoria_fora_do_escopo');continue;}
    if(![r.litros,r.horas,r.metaIdeal].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>0)){reject(i,'medicao_invalida');continue;}
    if(typeof r.operacao!=='string'||!r.operacao.startsWith('Operação fictícia')){reject(i,'operacao_invalida');continue;}
    accepted.push({source:'synthetic',eventId:r.id,id:r.placa,date:r.data,availableAt:r.availableAt,group:r.grupo,operation:r.operacao,activity:r.horas,liters:r.litros,meta:r.metaIdeal});
  }
  accepted.sort((a,b)=>a.date.localeCompare(b.date)||a.eventId.localeCompare(b.eventId));
  return {cutoff,accepted,rejected,quality:{total:history.rows.length,accepted:accepted.length,rejected:rejected.length,byReason:rejected.reduce((a,r)=>(a[r.reason]=(a[r.reason]||0)+1,a),{})}};
}
