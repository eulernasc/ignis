import test from 'node:test';
import assert from 'node:assert/strict';
import {reconstruct} from '../pipeline/history.mjs';
import {syntheticSnapshot} from '../pipeline/synthetic-snapshot.mjs';
import {featuresAt,labelAt,baseline,contextAt,backtest,demoForecast,scoreMetrics} from '../models/baseline.mjs';
import {buildSyntheticRequest,parseKumoResponse} from '../models/kumo.mjs';
const h=reconstruct(syntheticSnapshot());
test('features disponíveis na data de corte e rótulos futuros bloqueados',()=>{
  const cutoff='2026-09-28',f=featuresAt(h,cutoff);
  assert.equal(f.length,6);
  assert.equal(labelAt(h,f[0],'2026-10-05'),null);
  assert.ok(labelAt(h,f[0],'2026-10-06'));
  const changed=structuredClone(h);
  changed.rows.filter(r=>r.availableAt>cutoff).forEach(r=>r.litros*=100);
  assert.deepEqual(featuresAt(changed,cutoff),f);
  assert.ok(contextAt(h,'2026-10-13').every(r=>r.labelAvailableAt<='2026-10-13'));
});
test('baseline não inventa probabilidade, duas janelas de teste e métricas',()=>{
  const d=demoForecast();assert.equal(d.rows.length,6);assert.ok(d.rows.every(r=>r.probability===null));
  const report=backtest(h);assert.equal(report.trend.metrics.n,12);assert.equal(report.persistence.metrics.n,12);
  for(const r of Object.values(report)){const m=r.metrics;assert.equal(m.tp+m.fp+m.fn+m.tn,m.n);assert.ok(m.mae>=0);}
  assert.equal(scoreMetrics([]).precision,null);
  assert.equal(baseline({id:'SIM-P01',cutoff:'2026-10-01',efficiency7:94,delta7:-7,limit:90}).alert,true);
});
test('contrato Kumo: contexto rotulado, consulta sem target e sem identificadores reais',()=>{
  const p=buildSyntheticRequest();
  assert.equal(p.model,'kumo-tabular');
  assert.ok(p.context.instance_table.columns.includes('target'));
  assert.ok(!p.predict.instance_table.columns.includes('target'));
  assert.equal(p.predict.instance_table.rows.length,6);
  assert.equal(new Set(p.context.instance_table.rows.map(r=>r.at(-1))).size,2);
  assert.ok(!JSON.stringify(p).includes('SIM-P01'));
  assert.throws(()=>buildSyntheticRequest('2026-09-15'));
});
test('validação estrita do retorno Kumo simulado',()=>{
  const p={model:'kumo-tabular',predictions:[{row_index:0,id:'q-0',prediction:'yes',probabilities:{yes:.7,no:.3}}]};
  assert.equal(parseKumoResponse(p,1)[0].probability,.7);
  assert.throws(()=>parseKumoResponse({...p,predictions:[{...p.predictions[0],probabilities:{yes:2,no:-1}}]},1));
  assert.throws(()=>parseKumoResponse(p,2));
  assert.throws(()=>parseKumoResponse({...p,predictions:[{...p.predictions[0],row_index:1}]},1));
});
