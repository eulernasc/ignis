import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {capture,reconcile,buildForecastInput,reconcilePredictions,FEATURES} from './local-shadow.mjs';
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

test('prospective training is matched to lead, disjoint by label availability, no query labels',async()=>{
 const s={abastecimentos:[],maquinas:[],semanas:{}};
 for(let w=0;w<24;w++){
   const i=w*7;
   s.semanas['w'+w]={dataIni:date(i),dataFim:date(i+6),importedAt:date(i+7)};
   for(let a=0;a<24;a++)s.abastecimentos.push({placa:'SYN'+a,tipoIgnis:'pesada',data:date(i),periodoId:'w'+w,litros:100,horas:(a+w)%3===0?75:105,metaIdeal:1,operacao:'SYNTHETIC',combustivel:'DIESEL'});
 }
 const {snapshot,forecast}=await buildForecastInput(s,{asOf:date(165),crypto:webcrypto});
 assert.equal(forecast.leadDays,3);
 assert.equal(forecast.query.length,24);
 assert.equal(forecast.batchId,snapshot.batchId);
 assert.ok(forecast.train.every(r=>r.available<Math.min(...forecast.calibration.map(x=>x.cut))));
 assert.ok(forecast.calibration.every(r=>r.available<0));
 assert.ok(forecast.query.every(r=>Object.keys(r).sort().join(',')==='id,x'));
 assert.ok(!JSON.stringify(forecast).includes('SYNTHETIC')&&!('secret' in forecast));
 const p={schema:'ignis-forecast-scores-v1',source:'current_snapshot_only',batchId:snapshot.batchId,capturedOn:snapshot.capturedOn,targetStart:snapshot.targetStart,targetEnd:snapshot.targetEnd,scoredOn:snapshot.capturedOn,model:'kumo-medium-512-v1',thresholds:{kumo:.5,logistic:.5,hybrid:.5},rows:forecast.query.map(r=>({id:r.id,kumo:.7,logistic:.3,hybrid:.5}))};
 const start=168;
 s.semanas.future={dataIni:date(start),dataFim:date(start+6),importedAt:date(start+7)};
 for(let a=0;a<24;a++)s.abastecimentos.push({placa:'SYN'+a,tipoIgnis:'pesada',data:date(start),periodoId:'future',litros:100,horas:a%3===0?75:105,metaIdeal:1,operacao:'SYNTHETIC',combustivel:'DIESEL'});
 const result=await reconcilePredictions(snapshot,p,s,{asOf:date(176),crypto:webcrypto});
 assert.equal(result.labeled,24);assert.equal(result.metrics.kumo.tp,8);assert.equal(result.metrics.kumo.fp,16);assert.equal(result.metrics.logistic.fn,8);assert.equal(result.coverage,1);assert.ok(!('pairs' in result));
 await assert.rejects(()=>reconcilePredictions(snapshot,{...p,scoredOn:snapshot.targetStart},s,{asOf:date(176),crypto:webcrypto}));
 await assert.rejects(()=>reconcilePredictions(snapshot,{...p,rows:p.rows.slice(1)},s,{asOf:date(176),crypto:webcrypto}));
 await assert.rejects(()=>reconcilePredictions(snapshot,{...p,batchId:'0'.repeat(64)},s,{asOf:date(176),crypto:webcrypto}));
});
