// Synthetic cross-language integration. Never provide corporate files to this script.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {buildForecastInput,reconcilePredictions} from './local-shadow.mjs';
const [mode,dir]=process.argv.slice(2);
if(!['capture','evaluate'].includes(mode)||!dir)throw Error('Usage: capture|evaluate <temporary directory>');
const DAY=86400000;
const iso=t=>new Date(t).toISOString().slice(0,10);
const read=name=>JSON.parse(fs.readFileSync(dir+'/'+name,'utf8'));
const write=(name,data)=>fs.writeFileSync(dir+'/'+name,JSON.stringify(data),{flag:'wx'});
function stateFor(captured){
 const cut=Date.parse(captured+'T00:00:00Z');
 const lead=(8-new Date(cut).getUTCDay())%7||7;
 const start=cut+lead*DAY;
 const s={abastecimentos:[],maquinas:[],semanas:{}};
 for(let week=-24;week<=0;week++){
   const a=start+week*7*DAY,b=a+6*DAY,key='synthetic-'+week;
   s.semanas[key]={dataIni:iso(a),dataFim:iso(b),importedAt:iso(b+DAY)};
   for(let i=0;i<12;i++){
     const group=['pesada','leve','maquina'][i%3],lim=[90,93,95][i%3];
     const e=lim+(i%4===0?-12:i%4===1?8:(week+i)%5===0?-10:5);
     const h=group==='maquina'?100:100*e/100,l=group==='maquina'?100/(e/100):100;
     s.abastecimentos.push({placa:'SYNTHETIC-'+i,tipoIgnis:group,data:iso(a),periodoId:key,litros:l,horas:h,metaIdeal:1,operacao:'SYNTHETIC-OP',combustivel:'DIESEL'});
   }
 }
 return s;
}
if(mode==='capture'){
 // The Python scorer validates its actual local day; CI sets TZ consistently.
 const captured=new Date().toISOString().slice(0,10),s=stateFor(captured);
 // Remove the whole future target interval from the capture input.
 const original=structuredClone(s);delete s.semanas['synthetic-0'];
 s.abastecimentos=s.abastecimentos.filter(r=>r.periodoId!=='synthetic-0');
 const {snapshot,forecast}=await buildForecastInput(s,{asOf:captured,crypto:webcrypto});
 assert.equal(forecast.query.length,12);
 assert.ok(!('secret' in forecast)&&forecast.query.every(r=>Object.keys(r).sort().join(',')==='id,x'));
 const alternate=await buildForecastInput(original,{asOf:captured,crypto:webcrypto});
 assert.deepEqual(forecast.query.map(r=>r.x),alternate.forecast.query.map(r=>r.x));
 assert.deepEqual(forecast.train,alternate.forecast.train);
 assert.deepEqual(forecast.calibration,alternate.forecast.calibration);
 write('snapshot.json',snapshot);write('forecast.json',forecast);
 console.log('Capture JS: '+forecast.train.length+' train, '+forecast.calibration.length+' calibration, '+forecast.query.length+' queries; lead '+forecast.leadDays);
}else{
 const snapshot=read('snapshot.json'),scores=read('scores.json'),s=stateFor(snapshot.capturedOn);
 const after=iso(Date.parse(snapshot.targetEnd)+2*DAY);
 const result=await reconcilePredictions(snapshot,scores,s,{asOf:after,crypto:webcrypto});
 assert.equal(result.labeled,12);assert.equal(result.coverage,1);assert.equal(result.predicted,12);
 assert.equal(result.timestampIndependentlyVerified,false);
 assert.equal(result.operationallyValidated,false);
 assert.ok(!('pairs' in result)&&!('rows' in result)&&!('secret' in result));
 for(const m of Object.values(result.metrics))assert.equal(m.tp+m.fp+m.fn+m.tn,12);
 await assert.rejects(()=>reconcilePredictions(snapshot,{...scores,batchId:'0'.repeat(64)},s,{asOf:after,crypto:webcrypto}));
 await assert.rejects(()=>reconcilePredictions(snapshot,scores,s,{asOf:snapshot.targetEnd,crypto:webcrypto}));
 const partial=structuredClone(s);partial.abastecimentos=partial.abastecimentos.filter(r=>!(r.periodoId==='synthetic-0'&&r.placa==='SYNTHETIC-0'));
 const reduced=await reconcilePredictions(snapshot,scores,partial,{asOf:after,crypto:webcrypto});
 assert.equal(reduced.labeled,11);assert.equal(reduced.missing,1);
 write('metrics.json',result);
 console.log('Synthetic cross-language integration passed. '+JSON.stringify(result));
}
