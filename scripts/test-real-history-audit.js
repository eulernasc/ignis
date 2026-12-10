import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../predictive/real-history-audit.js',import.meta.url),'utf8');
const ctx=vm.createContext({});vm.runInContext(src,ctx);
const shift=(n)=>new Date(Date.UTC(2026,8,7+n)).toISOString().slice(0,10);
const s={abastecimentos:[],semanas:{},maquinas:[]};
for(const [i,e] of [[0,100],[7,95],[21,85]]){const key='p'+i;s.semanas[key]={dataIni:shift(i),dataFim:shift(i+6),importedAt:shift(i+7)};s.abastecimentos.push({placa:'A',tipoIgnis:'pesada',data:shift(i),litros:100,horas:e,metaIdeal:1,periodoId:key,operacao:'X',combustivel:'DIESEL'});}
let before=JSON.stringify(s),r=ctx.ignisAuditRealHistory(s,'2026-10-10');
assert.equal(JSON.stringify(s),before);assert.equal(r.counts.pairs,1);assert.equal(r.counts.usableWeeks,3);assert.equal(r.historicallyVerified,false);assert.equal(r.metrics.trend.fn,1);
const late=structuredClone(s);late.semanas.p7.importedAt='2026-09-29';assert.equal(ctx.ignisAuditRealHistory(late,'2026-10-10').counts.pairs,0);
const dup=structuredClone(s);dup.abastecimentos.push({...dup.abastecimentos[0]});assert.equal(ctx.ignisAuditRealHistory(dup,'2026-10-10').counts.pairs,0);
const missing=structuredClone(s);missing.abastecimentos[0].metaIdeal=0;assert.equal(ctx.ignisAuditRealHistory(missing,'2026-10-10').counts.missingMeta,1);
const fork=structuredClone(s);fork.maquinas.push({placa:'A',tipo:'Empilhadeira'});assert.equal(ctx.ignisAuditRealHistory(fork,'2026-10-10').counts.excludedForklift,3);
assert.doesNotMatch(src,/\b(fetch|XMLHttpRequest|WebSocket|postMessage|saveState|setDoc|updateDoc|localStorage|sessionStorage|indexedDB)\s*\(/);
console.log('Auditoria local: leitura, corte temporal, metas, duplicidade e empilhadeiras verificados.');
