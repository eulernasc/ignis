/* Private prospective UI, mounted only while the ADM Master page is active. */
import {mountProspective} from './admin-ui.mjs?v=2026.12.11.design2';
import {mountQuality} from '../quality/ui.mjs?v=quality2';
let panel=null,quality=null,owner=null;
const root=()=>document.getElementById('ignis-prospective-panel');
const current=()=>window._authUser;
const allowed=()=>current()?.role==='adm'&&current()===owner&&window._dadosCarregados===true&&!window._ignisSyncConflict&&!window._ignisMaintenanceState?.active&&document.getElementById('page-predictive')?.classList.contains('active');
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

/* Visual structure uses the host application's design tokens and components.
 * The laboratory remains available on demand, in its original sandbox. */
function prepareLayout(){
 const page=document.getElementById('page-predictive'),panel=root();
 if(!page||!panel||page.dataset.predLayout==='1')return;
 const doc=page.ownerDocument;
 const audit=page.querySelector('#predictive-audit-button')?.closest('section');
 const frame=page.querySelector('#ignis-predictive-frame');
 if(!audit||!frame)return;
 const style=doc.createElement('style');
 style.textContent=`
 #page-predictive .ignis-pred-section{margin:0 0 16px;min-width:0}
 #page-predictive .ignis-pred-section .chart-title{margin:0!important}
 #page-predictive .ignis-pred-section-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:18px}
 #page-predictive .ignis-pred-step{font:600 12px 'DM Mono',monospace;color:var(--accent);border:1px solid var(--border);border-radius:8px;padding:6px 9px}
 #page-predictive .ignis-pred-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0}
 #page-predictive .ignis-pred-actions .btn{white-space:normal;text-align:center}
 #page-predictive .ignis-pred-status{font-size:13px;line-height:1.65;white-space:pre-line;color:var(--text2);margin:12px 0;overflow-wrap:anywhere}
 #page-predictive .ignis-pred-status:empty{display:none}
 #page-predictive .ignis-pred-files{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:12px 0 18px}
 #page-predictive .ignis-pred-file{display:grid;gap:8px;font-size:12px;color:var(--text2);min-width:0}
 #page-predictive .ignis-pred-file>span{font-weight:600;color:var(--text2)}
 #page-predictive .ignis-pred-file input[hidden]{display:none!important}
 #page-predictive .ignis-pred-file-shell{display:flex;align-items:center;gap:12px;min-width:0;padding:9px 10px 9px 14px;background:var(--bg);border:1px solid var(--border);border-radius:10px}
 #page-predictive .ignis-pred-file-shell:focus-within{border-color:var(--accent)}
 #page-predictive .ignis-pred-file-shell>.ui-icon{flex:0 0 20px;width:20px;height:20px;color:var(--accent)}
 #page-predictive .ignis-pred-file-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--text2)}
 #page-predictive .ignis-pred-file-name.has-file{color:var(--text)}
 #page-predictive .ignis-pred-file-button{flex:0 0 auto;white-space:nowrap;padding:8px 12px!important;font-size:12px!important}
 #page-predictive .ignis-pred-file-button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
 #page-predictive .ignis-pred-file-button:disabled{opacity:.45;cursor:not-allowed;transform:none!important}
 #page-predictive .ignis-pred-table-wrap{scrollbar-width:thin;scrollbar-color:#38414c #141a22}
 #page-predictive .ignis-pred-table-wrap::-webkit-scrollbar{height:6px}
 #page-predictive .ignis-pred-table-wrap::-webkit-scrollbar-track{background:#141a22}
 #page-predictive .ignis-pred-table-wrap::-webkit-scrollbar-thumb{background:#38414c;border-radius:8px}
 #page-predictive .ignis-pred-help{border-top:1px solid var(--border);margin-top:16px;padding-top:12px;color:var(--text2);font-size:12px;line-height:1.6}
 #page-predictive .ignis-pred-help summary,#page-predictive .ignis-pred-extra>summary{cursor:pointer;font-weight:600;color:var(--text)}
 #page-predictive .ignis-pred-help p{margin:8px 0 0}
 #page-predictive .ignis-pred-extra{margin-bottom:16px}
 #page-predictive .ignis-pred-extra>summary{font-size:14px;line-height:1.5}
 #page-predictive .ignis-pred-extra[open]>summary{margin-bottom:16px}
 #page-predictive .ignis-pred-empty{border:1px dashed var(--border);border-radius:10px;padding:24px 12px;text-align:center;margin-top:14px}
 #page-predictive .ignis-pred-empty strong{font-size:13px;color:var(--text)}
 #page-predictive .ignis-pred-empty p{max-width:500px;margin:6px auto 0}
 #page-predictive .ignis-pred-table-wrap{max-width:100%;overflow-x:auto;white-space:normal;margin:14px 0}
 #page-predictive .ignis-pred-table{width:100%;border-collapse:collapse;font-size:12px;min-width:560px}
 #page-predictive .ignis-pred-table th,#page-predictive .ignis-pred-table td{padding:10px 12px;text-align:right;border-bottom:1px solid var(--border);white-space:nowrap}
 #page-predictive .ignis-pred-table th:first-child,#page-predictive .ignis-pred-table td:first-child{text-align:left}
 #page-predictive .ignis-pred-table th{color:var(--text2);font-weight:600}
 #page-predictive .ignis-pred-table td{color:var(--text);font-variant-numeric:tabular-nums}
 #page-predictive .ignis-pred-kpis .kpi-label{padding-right:0!important}
 #page-predictive .ignis-pred-kpis .page-sub{overflow-wrap:anywhere}
 #page-predictive .ignis-pred-notice{font-size:12px;color:var(--text2);line-height:1.6;margin:0 0 16px;padding:10px 14px;border-left:2px solid var(--accent);background:var(--bg2);border-radius:6px}
 #page-predictive #ignis-prospective-panel[hidden]{display:none!important}
 @media(max-width:768px){
 #page-predictive .ignis-pred-files{grid-template-columns:minmax(0,1fr)}
 #page-predictive .ignis-pred-file-shell{gap:8px;padding:8px}
 #page-predictive .ignis-pred-file-button{padding:8px!important}
 #page-predictive .ignis-pred-actions .btn{flex:1 1 100%;justify-content:center}
 #page-predictive .ignis-pred-section{padding:16px!important}
 #page-predictive .ignis-pred-kpis .kpi-card{min-width:0}
 }
 `;
 doc.head.append(style);
 const header=doc.createElement('div');header.className='page-header';
 header.innerHTML='<div class="page-header-title"><div class="page-title">Inteligência Preditiva</div><div class="page-sub">Monitoramento e validação semanal de eficiência</div></div>';
 const notice=doc.createElement('p');notice.className='ignis-pred-notice';
 notice.textContent='Modo experimental · Exclusivo ADM Master · Processamento privado e local · Sem alertas operacionais homologados.';
 const extra=(label,node)=>{const d=doc.createElement('details');d.className='chart-card ignis-pred-extra';const h=doc.createElement('summary');h.textContent=label;d.append(h,node);return d;};
 panel.removeAttribute('style');
 audit.removeAttribute('style');
 const oldTitle=audit.querySelector('.page-title');if(oldTitle)oldTitle.remove();
 const auditBox=extra('Diagnóstico do histórico e pacote privado',audit);
 const labBox=extra('Laboratório de simulação (dados fictícios)',frame);
 frame.style.colorScheme='dark';
 frame.style.background='var(--bg2)';
 // Keep the original sandbox; only load the new visual revision of the local laboratory.
 frame.src='predictive/IGNIS-LAB.html?v=2026.12.11.design2';
 page.prepend(header,notice);page.append(panel,auditBox,labBox);
 page.dataset.predLayout='1';
}

window.ignisCloseProspective=()=>{
 quality?.destroy();quality=null;
 panel?.clear();panel=null;owner=null;
 const el=root();if(el){el.replaceChildren();el.hidden=true;}
};
window.ignisOpenProspective=()=>{
 const el=root();if(!el||current()?.role!=='adm')return;
 prepareLayout();
 if(panel&&owner===current()&&allowed()){panel.refresh();quality?.refresh();return;}
 window.ignisCloseProspective();owner=current();el.hidden=false;
 if(!allowed()){
   el.textContent='Aguarde a sincronização e confirme a sessão ADM Master. Reabra a aba quando os dados estiverem disponíveis.';
   return;
 }
 panel=mountProspective(el,{authorized:allowed,getInput:()=>state,today,confirmLocal:()=>confirm('Confirma autorização corporativa para esta análise local e para manter os arquivos privados em pasta aprovada, não sincronizada? Não envie arquivos de entrada, chave ou previsão a serviços externos.')});
 const qualityRoot=el.ownerDocument.createElement('div');el.append(qualityRoot);
 quality=mountQuality(qualityRoot,{authorized:allowed,categoryFor:plate=>typeof getMaquina==='function'?(getMaquina(plate)?.tipoIgnis||''):''});
};
if(document.getElementById('page-predictive')?.classList.contains('active'))window.ignisOpenProspective();
