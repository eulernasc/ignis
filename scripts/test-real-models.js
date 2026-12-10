import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../predictive/real-models.js',import.meta.url),'utf8');const ctx=vm.createContext({});vm.runInContext(src,ctx);
const date=n=>new Date(Date.UTC(2026,0,5+n)).toISOString().slice(0,10);
const s={abastecimentos:[],semanas:{},maquinas:[]};
for(let week=0;week<30;week++){
 const id='p'+week,start=7*week;s.semanas[id]={dataIni:date(start),dataFim:date(start+6),importedAt:date(start+7)};
 for(let a=0;a<20;a++){let eff=a%2===0?80+week%4:105-week%4;s.abastecimentos.push({placa:'S'+a,tipoIgnis:'pesada',data:date(start),litros:100,horas:eff,metaIdeal:1,periodoId:id,operacao:'TESTE',combustivel:'DIESEL'});}
}
const snapshot=JSON.stringify(s),r=ctx.ignisEvaluateRealModels(s,'2026-10-10');
assert.equal(snapshot,JSON.stringify(s));assert.equal(r.status,'preliminary');assert.ok(r.split.train>50&&r.split.calibration>=20&&r.split.test>=20);assert.equal(r.historicallyVerified,false);assert.equal(r.metrics.logisticDefault.n,r.metrics.trend.n);assert.ok(r.metrics.logisticDefault.accuracy>.9);
const alt=structuredClone(s);alt.semanas.p0.dataFim=date(4);assert.ok(ctx.ignisEvaluateRealModels(alt,'2026-10-10').counts.variable>0);
const dup=structuredClone(s);dup.abastecimentos.push({...dup.abastecimentos[0]});assert.ok(ctx.ignisEvaluateRealModels(dup,'2026-10-10').counts.ambiguous>=2);
const late=structuredClone(s);for(const p of Object.values(late.semanas))p.importedAt='2026-10-01';assert.notEqual(ctx.ignisEvaluateRealModels(late,'2026-10-10').status,'preliminary');
assert.ok(r.development);assert.equal(r.development.metrics.balanced.n,r.split.test);assert.ok(r.development.ranking.balanced.auc>=0&&r.development.ranking.balanced.auc<=1);assert.equal(r.holdoutPreviouslyInspected,true);
const pkg=ctx.ignisBuildPrivateKumoPackage(s,'2026-10-10');
assert.equal(pkg.features.length,17);assert.equal(pkg.splits.train.length,r.split.train);
assert.ok(pkg.splits.train.every(z=>z.x.length===17&&z.x.every(Number.isFinite)));
assert.ok(Math.max(...pkg.splits.train.map(z=>z.available))<Math.min(...pkg.splits.calibration.map(z=>z.cut)));
assert.ok(Math.max(...pkg.splits.calibration.map(z=>z.available))<Math.min(...pkg.splits.test.map(z=>z.cut)));
assert.ok(!JSON.stringify(pkg).includes('TESTE')&&!JSON.stringify(pkg).includes('DIESEL')&&!JSON.stringify(pkg).includes('2026-'));
assert.equal(JSON.stringify(s),snapshot);
assert.doesNotMatch(src,/\b(fetch|XMLHttpRequest|WebSocket|postMessage|saveState|setDoc|updateDoc|localStorage|sessionStorage|indexedDB)\s*\(/);
console.log('Regressão local: cortes temporais, intervalos variáveis, ausência de mutação e rede verificados.');
