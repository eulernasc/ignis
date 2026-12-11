import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {capture,reconcile,FEATURES} from './local-shadow.mjs';
const date=n=>new Date(Date.UTC(2026,10,16+n)).toISOString().slice(0,10);
function fixture(){
 const s={abastecimentos:[],maquinas:[],semanas:{}};
 for(const [w,e] of [[0,100],[7,85],[14,78],[28,80]]){
   s.semanas['p'+w]={dataIni:date(w),dataFim:date(w+6),importedAt:date(w+7)};
   s.abastecimentos.push({placa:'PRIVATE-PLATE',tipoIgnis:'pesada',data:date(w),periodoId:'p'+w,litros:100,horas:e,metaIdeal:1,operacao:'PRIVATE-OP',combustivel:'DIESEL'});
 }
 return s;
}
test('captures only closed available past at actual date; no plate, operation, or raw activity',async()=>{
 const s=fixture(),original=JSON.stringify(s);
 const p=await capture(s,{asOf:date(25),crypto:webcrypto});
 assert.equal(p.targetStart,date(28));assert.equal(p.targetEnd,date(34));assert.equal(p.rows.length,1);
 assert.equal(p.rows[0].x.length,FEATURES.length);assert.equal(p.rows[0].x[0],-12);
 assert.ok(!JSON.stringify(p).includes('PRIVATE-PLATE')&&!JSON.stringify(p).includes('PRIVATE-OP')&&!JSON.stringify(p).includes('DIESEL'));
 assert.equal(JSON.stringify(s),original);
 const changed=structuredClone(s);changed.abastecimentos.at(-1).horas=200;
 const q=await capture(changed,{asOf:date(25),crypto:webcrypto});
 assert.deepEqual(q.rows[0].x,p.rows[0].x);
});
test('evaluation only after target closes and import is available; changes are not silently labeled',async()=>{
 const s=fixture(),p=await capture(s,{asOf:date(25),crypto:webcrypto});
 await assert.rejects(()=>reconcile(p,s,{asOf:date(33),crypto:webcrypto}));
 assert.equal((await reconcile(p,s,{asOf:date(35),crypto:webcrypto})).labeled,0);
 const result=await reconcile(p,s,{asOf:date(36),crypto:webcrypto});
 assert.equal(result.predicted,1);assert.equal(result.labeled,1);assert.equal(result.metrics.persistence.tp,1);
 const changed=structuredClone(s);changed.abastecimentos.at(-1).operacao='OTHER';
 const r=await reconcile(p,changed,{asOf:date(36),crypto:webcrypto});assert.equal(r.changed,1);assert.equal(r.labeled,0);
});
test('duplicate snapshot keys rejected and overlapping history removed',async()=>{
 const s=fixture(),p=await capture(s,{asOf:date(25),crypto:webcrypto});
 p.rows.push({...p.rows[0]});await assert.rejects(()=>reconcile(p,s,{asOf:date(36),crypto:webcrypto}));
 s.abastecimentos.push({...s.abastecimentos[1]});
 const q=await capture(s,{asOf:date(25),crypto:webcrypto});assert.equal(q.rows[0].x[2],10);
});
