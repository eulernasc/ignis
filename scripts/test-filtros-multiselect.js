'use strict';
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const html=read('index.html'),shared=read('ignis-multiselect.js'),plan=read('planejamento2027.js');
new Function(shared);
new Function(plan);
assert.match(html,/ignis-multiselect\.js\?v=20261210a/);
for(const id of ['planOperation','planPlate','planGroup'])
  assert.ok(plan.includes('ignisMultiFilter.render("'+id+'"'),'Filtro ausente: '+id);
assert.match(read('planejamento2027.css'),/#page-planejamento \.ignis-shared-filter/);
assert.doesNotMatch(html,/function renderDashMixedSummary\(/,'Dashboard não pode ter modo misto novo');

let applied=0;
const context=vm.createContext({
  Set,Map,Array,Promise,console,
  window:{matchMedia:()=>({matches:false})},
  document:{addEventListener(){},getElementById(){return null;}}
});
vm.runInContext(shared,context);
const filters=context.window.ignisMultiFilter;
const cfg={
  caption:'Operação',title:'Operações',allLabel:'Todas as operações',
  countLabel:'operações',placeholder:'Buscar operação',
  options:[['Ribas','Ribas'],['Betim','Betim'],['Juatuba','Juatuba']],
  onApply:()=>applied++
};
const markup=filters.render('planOperation',cfg);
assert.match(markup,/Concluir/);
assert.match(markup,/checkbox/);
assert.match(markup,/Buscar operação/);
assert.equal(filters.selected('planOperation'),null,'Começar com todas as operações');
filters.change('planOperation','Juatuba',false);
filters.apply('planOperation');
assert.equal(applied,1);
assert.deepEqual(Array.from(filters.selected('planOperation')).sort(),['Betim','Ribas']);
filters.render('planOperation',cfg);
assert.deepEqual(Array.from(filters.selected('planOperation')).sort(),['Betim','Ribas'],
  'Seleção persiste após re-render do Acompanhamento');
filters.change('planOperation','Ribas',false);
filters.cancel('planOperation');
assert.deepEqual(Array.from(filters.selected('planOperation')).sort(),['Betim','Ribas'],
  'Cancelar não deve aplicar seleção provisória');
filters.setSelection('planOperation',['Ribas','Juatuba']);
assert.deepEqual(Array.from(filters.selected('planOperation')).sort(),['Juatuba','Ribas']);
filters.reset('planOperation');
assert.equal(filters.selected('planOperation'),null,'Limpar filtros deve reativar Todos');

filters.render('planGroup',{
  caption:'Tipo',options:[['maquinas','Máquinas'],['pesada','Frota pesada'],['leve','Frota leve']],
  allLabel:'Todos os tipos'
});
filters.setSelection('planGroup',['maquinas','pesada']);
assert.deepEqual(Array.from(filters.selected('planGroup')).sort(),['maquinas','pesada']);
console.log('OK: filtros exclusivos do Acompanhamento, múltiplas seleções, Concluir, Cancelar e Limpar.');

const emptyCfg={...cfg,allowEmpty:true,emptyLabel:'Nenhuma operação'};
filters.render('emptyTest',emptyCfg);
filters.all('emptyTest',false);
filters.apply('emptyTest');
assert.equal(filters.selected('emptyTest').size,0);
assert.match(filters.render('emptyTest',emptyCfg),/Nenhuma operação/);
filters.render('emptyTest',{...emptyCfg,options:[]});
assert.equal(filters.selected('emptyTest').size,0);
filters.render('emptyTest',emptyCfg);
assert.equal(filters.selected('emptyTest').size,0);
filters.all('emptyTest',true);
filters.apply('emptyTest');
assert.equal(filters.selected('emptyTest'),null);
filters.setSelection('emptyTest',[]);
assert.equal(filters.selected('emptyTest').size,0);

const checks=['Ribas','Betim','Juatuba'].map(value=>({value,checked:true}));
const allCheck={checked:true,indeterminate:false},label={textContent:''};
const mockDoc={querySelectorAll(q){return q.endsWith(':checked')?checks.filter(c=>c.checked):checks;},
 getElementById(id){if(id.includes('label'))return label;if(id.includes('all'))return allCheck;return null;}};
const dashCtx=vm.createContext({window:{},document:mockDoc,Set,renderDashboard(){},populatePlacaDropdown(){},renderComparativo(){},renderCompFinanceiro(){},renderRelatorio(){},arlaRenderRelatorio(){}});
for(const name of ['ignisReadMultiChecks','ignisReconcileMultiSelection','ignisSyncMultiMaster','dashOperationName','getSelectedOps','syncDashboardOpSelection','toggleAllOps','onOpCheckChange','syncCompOpSelection','getSelectedCompOps','relOpUpdateLabel','getRelOpSelecionadas','arlaGetSelectedOps','arlaOnOpChange','arlaToggleAllOps']){
 const start=html.indexOf('function '+name+'(');
 const end=html.indexOf('\n}',start)+2;
 assert.ok(start>=0&&end>start,name);
 vm.runInContext(html.slice(start,end),dashCtx);
}
const run=code=>vm.runInContext(code,dashCtx);
assert.equal(run('getSelectedOps()'),null);
run('toggleAllOps({checked:false})');
assert.ok(checks.every(c=>!c.checked));assert.equal(run('getSelectedOps().size'),0);assert.equal(label.textContent,'Nenhuma operação');
assert.equal(run('getSelectedCompOps().size'),0);
assert.equal(run('getRelOpSelecionadas().length'),0);
assert.equal(run('arlaGetSelectedOps().size'),0);
checks[0].checked=true;run('onOpCheckChange()');assert.deepEqual([...run('getSelectedOps()')],['Ribas']);
run('toggleAllOps({checked:true})');assert.ok(checks.every(c=>c.checked));assert.equal(run('getSelectedOps()'),null);
assert.equal(run('getSelectedCompOps()'),null);assert.equal(run('getRelOpSelecionadas()'),null);assert.equal(run('arlaGetSelectedOps()'),null);
console.log('OK: seleção vazia distinta de Todos no Dashboard, Comparativo, Relatório, ARLA e Acompanhamento.');

assert.match(html,/renderOpChart\(list, isKmL\);/,'Cards devem receber a mesma lista filtrada dos KPIs');
assert.doesNotMatch(html,/renderOpChart\(baseList/,'Cards não devem renderizar operações fora do filtro');
assert.doesNotMatch(html,/opacity:\$\{isSelected\?1:\.35\}/);

 // Reproduz o problema de desmarcar placas/modelos enquanto um tipo está ativo.
const groupsBySelector={'.placa-check':['P1','P2'],'.modelo-check':['M1','M2'],'.comp-op-check':['Ribas','Betim'],'.rel-op-check':['Ribas','Betim'],'.arla-op-check':['Ribas','Betim']};
const lists=Object.fromEntries(Object.entries(groupsBySelector).map(([k,values])=>[k,values.map(value=>({value,checked:true}))]));
const ids=['placa-all-check','modelo-all-check','comp-op-all-check','rel-op-all','arla-op-all-check','placa-dropdown-label','modelo-dropdown-label','comp-op-dropdown-label','rel-op-label','arla-op-dropdown-label'];
const nodes=Object.fromEntries(ids.map(k=>[k,{checked:true,indeterminate:false,textContent:''}]));
const ctx=vm.createContext({Set,Map,window:{},document:{querySelectorAll(q){const a=lists[q.replace(':checked','')]||[];return q.endsWith(':checked')?a.filter(x=>x.checked):a;},getElementById:id=>nodes[id]||null},renderDashboard(){},renderComparativo(){},renderCompFinanceiro(){},renderRelatorio(){},arlaRenderRelatorio(){}});
for(const name of ['ignisReadMultiChecks','ignisReconcileMultiSelection','ignisSyncMultiMaster','getSelectedPlacas','getSelectedModelos','getSelectedCompOps','getRelOpSelecionadas','arlaGetSelectedOps','toggleAllPlacas','sincPlacaAllCheck','updatePlacaLabel','onPlacaCheckChange','toggleAllModelos','_sincModeloAllCheck','_updateModeloLabel','onModeloCheckChange','toggleAllCompOps','syncCompOpSelection','onCompOpCheckChange','relOpToggleAll','relOpUpdateLabel','arlaToggleAllOps','arlaOnOpChange']){
 const start=html.indexOf('function '+name+'('),end=html.indexOf('\n}',start)+2;
 assert.ok(start>=0&&end>start,name);vm.runInContext(html.slice(start,end),ctx);
}
for(const [selector,master,action,getter] of [
 ['.placa-check','placa-all-check','toggleAllPlacas','getSelectedPlacas'],
 ['.modelo-check','modelo-all-check','toggleAllModelos','getSelectedModelos'],
 ['.comp-op-check','comp-op-all-check','toggleAllCompOps','getSelectedCompOps'],
 ['.rel-op-check','rel-op-all','relOpToggleAll','getRelOpSelecionadas'],
 ['.arla-op-check','arla-op-all-check','arlaToggleAllOps','arlaGetSelectedOps']]){
 assert.equal(ctx[getter](),null,selector+' inicialmente todos');
 nodes[master].checked=false;ctx[action](nodes[master]);
 const empty=ctx[getter]();assert.equal(empty.size??empty.length,0,selector+' nenhum');
 assert.equal(nodes[master].checked,false);
 const remembered=ctx.ignisReconcileMultiSelection(new Set(empty),['NOVO']);
 assert.equal(remembered.size,0,selector+' preserva vazio durante troca de tipo');
 const prev=lists[selector];lists[selector]=[];
 assert.equal(ctx[getter]().size??ctx[getter]().length,0,selector+' sem opções');
 lists[selector]=prev;nodes[master].checked=true;ctx[action](nodes[master]);assert.equal(ctx[getter](),null);
}
assert.match(html,/if\(placasSel instanceof Set\)/);
assert.match(html,/if \(modelosSel instanceof Set\)/);
assert.doesNotMatch(html,/placasSel instanceof Set && placasSel.size > 0|modelosSel instanceof Set && modelosSel.size > 0/);
console.log('OK: desmarcar todos, troca de escopo e remarcar em filtros nativos.');
