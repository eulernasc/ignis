import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const lab=fs.readFileSync(new URL('../predictive/IGNIS-LAB.html',import.meta.url),'utf8');
const build=JSON.parse(fs.readFileSync(new URL('../version.json',import.meta.url),'utf8')).build;
assert.match(html,/id="ignis-predictive-frame"[^>]*sandbox="allow-scripts"[^>]*referrerpolicy="no-referrer"/);
assert.ok(!html.match(/id="ignis-predictive-frame"[^>]*\ssrc=/));
assert.ok(html.includes("frame.src='predictive/IGNIS-LAB.html?v="+build+"'"));
assert.ok(html.includes("if(page==='predictive' && window._authUser?.role!=='adm') return;"));
assert.ok(html.includes("if (p.id==='predictive' && u.role!=='adm') return;"));
assert.match(lab,/connect-src 'none'/);
assert.doesNotMatch(lab,/https?:\/\/[^'\s]+/i);
assert.doesNotMatch(lab,/\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|postMessage)\s*\(/);
const script=lab.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(script);
console.log('IGNIS LAB: sandbox, bloqueio de rede, menu ADM e sintaxe confirmados.');

const entry=fs.readFileSync(new URL('../predictive/prospective/entry.mjs',import.meta.url),'utf8');
assert.match(entry,/current\(\)\?\.role==='adm'/);
assert.match(entry,/window\._dadosCarregados===true/);
assert.match(entry,/!window\._ignisSyncConflict/);
assert.match(entry,/getInput:\(\)=>state/);
assert.ok(html.includes("if(page!=='predictive')window.ignisCloseProspective?.();"));
assert.ok(html.includes('window.ignisOpenProspective?.();'));
assert.ok(html.includes('predictive/prospective/entry.mjs?v='+build));
for(const path of ['entry.mjs','admin-ui.mjs','controller.mjs','local-shadow.mjs']){
 const source=fs.readFileSync(new URL('../predictive/prospective/'+path,import.meta.url),'utf8');
 assert.doesNotMatch(source,/\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|postMessage|saveState)\s*\(/);
}
console.log('OK: integração prospectiva restrita à página ADM, sem envio ou gravação automática.');
