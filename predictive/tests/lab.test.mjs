import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateSynthetic,summarize,requireEmulator,LAB_PROJECT,LAB_HOST,LIMITS} from '../lab-core.mjs';
const rows=generateSynthetic();
test('fixture reproduzível: 42 dias x 6 equipamentos, sem dados reais',()=>{
  assert.equal(rows.length,252);assert.deepEqual(rows,generateSynthetic());
  assert.equal(new Set(rows.map(r=>r.id+'|'+r.date)).size,252);
  assert.ok(rows.every(r=>r.source==='synthetic'&&r.id.startsWith('SIM-')));
  assert.equal(rows.at(-1).date,'2026-10-12');
});
test('fórmulas IGNIS e limites por categoria',()=>{
  assert.deepEqual(LIMITS,{pesada:90,leve:93,maquinas:95});
  const r=(group,activity,liters,meta)=>({id:'SIM-P01',source:'synthetic',group,activity,liters,meta,operation:'SIM'});
  assert.equal(summarize([r('pesada',150,100,2)])[0].efficiency,75);
  assert.equal(summarize([r('maquinas',10,150,12)])[0].efficiency,80);
  const x=summarize([r('leve',100,10,10),r('leve',180,20,12)])[0];
  assert.ok(Math.abs(x.meta-340/30)<1e-10);
  assert.ok(Math.abs(x.actual-280/30)<1e-10);
});
test('registros não sintéticos e inválidos são recusados',()=>{
  assert.throws(()=>summarize([{...rows[0],source:'production'}]));
  assert.throws(()=>summarize([{...rows[0],liters:0}]));
  assert.throws(()=>summarize([{...rows[0],group:'empilhadeira'}]));
});
test('emulador: bloqueio por padrão, sem credenciais ou projeto externo',()=>{
  const env={FIRESTORE_EMULATOR_HOST:LAB_HOST,GCLOUD_PROJECT:LAB_PROJECT};
  assert.equal(requireEmulator(env),'http://127.0.0.1:8088');
  for(const e of [{},{...env,GCLOUD_PROJECT:'outro-projeto'},{...env,FIRESTORE_EMULATOR_HOST:'example.com:8088'},{...env,GOOGLE_APPLICATION_CREDENTIALS:'key.json'},{...env,GOOGLE_CLOUD_PROJECT:'outro'}]) assert.throws(()=>requireEmulator(e));
});
test('interface sem chamadas externas e regras default deny',()=>{
  const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
  assert.match(read('../lab.html'),/connect-src 'none'/);
  assert.doesNotMatch(read('../lab.mjs'),/\b(fetch|XMLHttpRequest|WebSocket|firebase)\b/i);
  assert.match(read('../firestore.rules'),/allow read, write: if false/);
  const config=JSON.parse(read('../firebase.json'));
  assert.equal(config.emulators.firestore.host,'127.0.0.1');
  assert.equal(config.emulators.firestore.port,8088);
  assert.equal(JSON.parse(read('../.firebaserc')).projects.default,LAB_PROJECT);
});
