/* Private prospective UI, mounted only while the ADM Master page is active. */
import {mountProspective} from './admin-ui.mjs?v=2026.12.11.4';
let panel=null,owner=null;
const root=()=>document.getElementById('ignis-prospective-panel');
const current=()=>window._authUser;
const allowed=()=>current()?.role==='adm'&&current()===owner&&window._dadosCarregados===true&&!window._ignisSyncConflict&&!window._ignisMaintenanceState?.active&&document.getElementById('page-predictive')?.classList.contains('active');
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
window.ignisCloseProspective=()=>{
 panel?.clear();panel=null;owner=null;
 const el=root();if(el){el.replaceChildren();el.hidden=true;}
};
window.ignisOpenProspective=()=>{
 const el=root();if(!el||current()?.role!=='adm')return;
 if(panel&&owner===current()){panel.refresh();return;}
 window.ignisCloseProspective();owner=current();el.hidden=false;
 if(!allowed()){
   el.textContent='Aguarde a sincronização e confirme a sessão ADM Master. Reabra a aba quando os dados estiverem disponíveis.';
   return;
 }
 panel=mountProspective(el,{authorized:allowed,getInput:()=>state,today,confirmLocal:()=>confirm('Confirma autorização corporativa para esta análise local e para manter os arquivos privados em pasta aprovada, não sincronizada? Não envie arquivos de entrada, chave ou previsão a serviços externos.')});
};
if(document.getElementById('page-predictive')?.classList.contains('active'))window.ignisOpenProspective();
