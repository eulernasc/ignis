import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const lab=fs.readFileSync(new URL('../predictive/IGNIS-LAB.html',import.meta.url),'utf8');
const build=JSON.parse(fs.readFileSync(new URL('../version.json',import.meta.url),'utf8')).build;
assert.match(html,/id="ignis-predictive-frame"[^>]*sandbox="allow-scripts"[^>]*referrerpolicy="no-referrer"/);
assert.ok(!html.match(/id="ignis-predictive-frame"[^>]*\ssrc=/));
const pageBuild=html.match(/<meta name="ignis-build" content="([^"]+)">/)?.[1];
assert.equal(pageBuild,build,'A versao publicada deve corresponder a meta do index');
const showPage=html.match(/function showPage\(page,el\) \{[\s\S]*?\n\}(?=\s*function setTab\()/)?.[0];
assert.ok(showPage,'Funcao de navegacao nao encontrada');
const noop=()=>{};
let frameSrc, loads=0;
const frame={hasAttribute:name=>name==='src'&&frameSrc!==undefined,set src(value){frameSrc=value;loads++;}};
const window={_authUser:{role:'user'},innerWidth:1024,scrollTo:noop};
const context=vm.createContext({
 window,
 document:{
  querySelectorAll:()=>[],
  querySelector:selector=>selector==='meta[name="ignis-build"]'?{content:pageBuild}:null,
  getElementById:id=>id==='ignis-predictive-frame'?frame:null,
 },
 _isPageDirty:()=>false,
 renderDashboard:noop, renderPendencias:noop, renderComparativo:noop,
 renderAbastecimentos:noop, renderMaquinas:noop,
});
vm.runInContext(showPage,context);
context.showPage('dashboard');
context.showPage('predictive');
assert.equal(loads,0,'O dashboard e perfis sem acesso nao devem carregar o LAB');
window._authUser.role='adm';
context.showPage('predictive');
assert.equal(frameSrc,'predictive/IGNIS-LAB.html?v='+build,'O LAB deve usar a versao atual');
context.showPage('predictive');
assert.equal(loads,1,'Voltar ao LAB nao deve recarregar o iframe na mesma sessao');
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
