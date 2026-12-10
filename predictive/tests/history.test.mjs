import test from 'node:test';
import assert from 'node:assert/strict';
import {syntheticSnapshot} from '../pipeline/synthetic-snapshot.mjs';
import {reconstruct,prepare} from '../pipeline/history.mjs';
test('reconstrói manifesto v4 e 252 registros em dois chunks',()=>{
  const h=reconstruct(syntheticSnapshot());
  assert.equal(h.rows.length,252);assert.equal(h.assets.length,6);
});
test('aplica remoção e substituição de período, preservando contagem',()=>{
  const s=syntheticSnapshot(), h=reconstruct(s), d=s.docs.get('dados_v4');
  const september=h.rows.filter(r=>r.periodoId==='2026-09');
  d._abastPatches=[{removed:'2026-09',version:'p',chunks:1}];
  s.docs.set('v4_abpatch_p_0',{version:'p',chunk:0,registros:[{...september[0],litros:999}]});
  d._abastCount=252-september.length+1;
  const result=reconstruct(s);assert.equal(result.rows.length,d._abastCount);assert.equal(result.rows.filter(r=>r.periodoId==='2026-09').length,1);
  assert.equal(result.rows.find(r=>r.periodoId==='2026-09').litros,999);
});
test('falha em chunk ausente, versão trocada, contagem e fonte indevidas',()=>{
  let s=syntheticSnapshot();s.docs.delete('v4_abast_sim_1');assert.throws(()=>reconstruct(s));
  s=syntheticSnapshot();s.docs.get('v4_abast_sim_1').version='bad';assert.throws(()=>reconstruct(s));
  s=syntheticSnapshot();s.docs.get('dados_v4')._abastCount++;assert.throws(()=>reconstruct(s));
  s=syntheticSnapshot();s.source='production';assert.throws(()=>reconstruct(s));
});
test('corte temporal respeita atraso de disponibilidade, sem vazamento futuro',()=>{
  const r=prepare(reconstruct(syntheticSnapshot()),'2026-10-01');
  assert.equal(r.accepted.length,180);assert.equal(r.rejected.length,72);
  assert.ok(r.accepted.every(x=>x.date<='2026-09-30'&&x.availableAt<='2026-10-01'));
  assert.equal(r.quality.byReason.posterior_ao_corte,72);
});
test('rejeita datas inválidas, disponibilidade ausente, medidas inválidas e empilhadeiras',()=>{
  const h=reconstruct(syntheticSnapshot());
  h.rows[0].data='2026-02-30';delete h.rows[1].availableAt;h.rows[2].litros=0;h.rows[3].grupo='empilhadeira';
  const r=prepare(h,'2026-10-13');
  assert.equal(r.accepted.length,248);assert.equal(r.quality.byReason.disponibilidade_temporal_desconhecida,2);
  assert.equal(r.quality.byReason.medicao_invalida,1);assert.equal(r.quality.byReason.categoria_fora_do_escopo,1);
});
test('duplicatas não são descartadas silenciosamente',()=>{
  const h=reconstruct(syntheticSnapshot());h.rows.push({...h.rows[0]});
  assert.throws(()=>prepare(h,'2026-10-13'),/duplicado/);
});
