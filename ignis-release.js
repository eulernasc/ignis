/* IGNIS — atualização obrigatória e destinatários confirmados na nuvem */
(function(){
  'use strict';
  const build=document.querySelector('meta[name="ignis-build"]').content;
  let releaseBlocked=false, releasePending=null, releaseChecked=false, releaseStarted=false, unsubscribe=null;
  let groupsStatus='pending';
  const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
  window.ignisSameEmailGroups=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
  function label(){
    const el=document.getElementById('ignis-release-label');
    if(!el)return;
    el.textContent=build;
    el.title=releaseBlocked?'Atualização obrigatória':!releaseChecked?'Versão não confirmada':groupsStatus==='ok'?'Versão atualizada · grupos confirmados':'Versão atualizada · grupos ainda não confirmados';
    el.style.color=releaseBlocked||groupsStatus==='error'?'var(--red)':releaseChecked&&groupsStatus==='ok'?'var(--green)':'var(--text3)';
  }
  function pending(){
    return typeof _firebaseSaveInFlight!=='undefined'&&(_firebaseSaveInFlight||!!_firebasePendingSnapshot);
  }
  function showUpdate(next){
    releaseBlocked=true;label();
    if(document.getElementById('ignis-release-modal'))return;
    const overlay=document.createElement('div');
    overlay.id='ignis-release-modal';
    overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Atualização obrigatória');
    overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:rgba(5,10,18,.88);display:grid;place-items:center;padding:18px';
    overlay.innerHTML='<div style="width:min(100%,440px);box-sizing:border-box;background:var(--bg2,#131e2e);color:var(--text1,#fff);border:1px solid var(--border,#34435c);border-radius:18px;padding:28px;text-align:center"><div style="font-size:32px;color:var(--accent,#60a5fa)">↻</div><h2 style="font-size:22px;margin:10px 0">Atualização disponível</h2><p style="color:var(--text2,#b6c4d7);line-height:1.6">Uma nova versão do IGNIS está disponível. Atualize para continuar. Seus dados e preferências serão preservados.</p><div id="ignis-release-details" style="padding:12px;margin:12px 0;border-radius:8px;background:var(--bg3,#1c2a40);font-size:12px"></div><button type="button" class="btn btn-primary" id="ignis-release-reload" style="width:100%;justify-content:center">Atualizar sistema</button><p id="ignis-release-wait" style="font-size:12px;color:var(--text2,#b6c4d7);margin:12px 0 0" role="status"></p></div>';
    document.body.appendChild(overlay);
    const roots=Array.from(document.body.children).filter(n=>n!==overlay&&n.tagName!=='SCRIPT'&&n.tagName!=='STYLE');
    roots.forEach(n=>{n.inert=true;});
    document.getElementById('ignis-release-details').textContent='Versão atual: '+build+' | Nova: '+next;
    const button=document.getElementById('ignis-release-reload');
    button.addEventListener('click',()=>{
      const info=document.getElementById('ignis-release-wait');
      if(pending()){info.textContent='Aguarde a confirmação das alterações em andamento e tente novamente.';return;}
      if(document.getElementById('arla-grupo-edit-id')?.value||document.getElementById('relg-edit-id')?.value){if(!confirm('Existe um formulário de grupo em edição. Campos ainda não salvos podem ser perdidos. Atualizar mesmo assim?'))return;}
      if(window._ignisSyncConflict){info.textContent='Existe um conflito de dados. O backup local será mantido. Verifique as alterações antes de atualizar.';if(!confirm('Há um conflito de sincronização. Atualizar preservará o backup local, mas alterações não confirmadas podem precisar ser refeitas. Continuar?'))return;}
      // Não apagar localStorage, IndexedDB, credenciais ou CacheStorage de outros apps da origem.
      const url=new URL(location.href);url.searchParams.set('ignis_build',next);url.searchParams.set('_refresh',Date.now().toString());location.replace(url.href);
    });
    button.focus();
  }
  window.ignisCheckRelease=async function(){
    if(releaseBlocked)return false;
    if(releasePending)return releasePending;
    releasePending=(async()=>{
      const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),8000);
      try{
        const url=new URL('version.json',location.href);url.searchParams.set('_',Date.now().toString());
        const response=await fetch(url.href,{cache:'no-store',signal:controller.signal});
        if(!response.ok)throw Error('Versão indisponível');
        const data=await response.json();
        if(typeof data.build!=='string'||!/^\d{4}\.\d{2}\.\d{2}\.\d+$/.test(data.build))throw Error('Versão inválida');
        releaseChecked=true;
        if(data.build!==build){showUpdate(data.build);return false;}
        label();return true;
      }catch(e){releaseChecked=false;label();return false;}
      finally{clearTimeout(timer);}
    })();
    try{return await releasePending;}finally{releasePending=null;}
  };
  function validGroups(d){
    return d&&['arlaGrupos','relGrupos'].every(k=>Array.isArray(d[k])&&d[k].every(g=>g&&typeof g.id==='string'&&Array.isArray(g.ops)&&typeof g.emails==='string'));
  }
  function applyGroups(d){
    if(!validGroups(d))throw Error('Cadastro de grupos inválido.');
    if(window._dadosCarregados!==true||pending())return false;
    const keys=['arlaGrupos','relGrupos'];
    if(keys.some(k=>!window.ignisSameEmailGroups(state[k],window._firebaseLightBaseline?.[k])))return false;
    const changed=keys.filter(k=>!window.ignisSameEmailGroups(state[k],d[k]));
    if(!changed.length)return true;
    // Não trocar revisão global nem tocar séries pesadas.
    keys.forEach(k=>{state[k]=d[k];});
    window._arlaState.grupos=state.arlaGrupos;window._relGrupos=state.relGrupos;
    _ignisUpdateLightBaseline(d,keys);
    try{
      const lean=JSON.parse(localStorage.getItem('fueltracker_v3')||'{}');
      keys.forEach(k=>{lean[k]=d[k];});
      localStorage.setItem('fueltracker_v3',JSON.stringify(lean));
      localStorage.setItem('arla_grupos',JSON.stringify(d.arlaGrupos));
      localStorage.setItem('rel_grupos',JSON.stringify(d.relGrupos));
    }catch(e){console.warn('IGNIS: cache de grupos não atualizado',e);}
    if(changed.includes('arlaGrupos')&&document.getElementById('page-arla')?.classList.contains('active')){
      try{arlaRenderGrupos();}catch(e){console.warn(e);}
    }
    if(changed.includes('relGrupos')&&document.getElementById('page-relatorio')?.classList.contains('active')){
      // Não apagar formulários em edição; a validação de envio usa a nuvem.
      try{if(!document.getElementById('relg-edit-id')?.value)relgRender();}catch(e){console.warn(e);}
    }
    return true;
  }
  function reportGroups(d){
    try{groupsStatus=applyGroups(d)?'ok':'pending';}catch(e){groupsStatus='error';}
    label();
  }
  window.ignisConfirmEmailGroups=async function(){
    if(!await window.ignisCheckRelease()){if(!releaseBlocked)showToast('Envio bloqueado: não foi possível confirmar a versão do IGNIS. Tente novamente.','error');return null;}
    if(!window._authUser||window._dadosCarregados!==true||pending()||window._ignisSyncConflict||window._ignisMaintenanceState?.active){
      showToast('Envio bloqueado: aguarde a sincronização ou resolva o conflito de dados.','error');return null;
    }
    try{
      const d=await window.fbReadEmailGroups();
      if(!validGroups(d))throw Error('Cadastro inválido');
      if(releaseBlocked||pending()||window._ignisSyncConflict)throw Error('Sincronização em andamento');
      reportGroups(d);
      if(groupsStatus!=='ok')throw Error('Alterações locais ainda não confirmadas');
      return d;
    }catch(e){groupsStatus='error';label();showToast('Envio bloqueado: não foi possível confirmar os grupos atualizados no Firebase.','error');return null;}
  };
  async function refresh(){
    await window.ignisCheckRelease();
    if(releaseBlocked||!window._authUser||!window._dadosCarregados||typeof window.fbReadEmailGroups!=='function')return;
    try{reportGroups(await window.fbReadEmailGroups());}catch(e){groupsStatus='error';label();}
  }
  function startGroups(){
    if(!window._authUser||window._dadosCarregados!==true||unsubscribe||typeof window.fbWatchEmailGroups!=='function')return;
    try{unsubscribe=window.fbWatchEmailGroups(reportGroups,()=>{groupsStatus='error';label();unsubscribe=null;});}catch(e){groupsStatus='error';label();}
  }
  window.ignisStartReleaseWatch=function(){
    if(releaseStarted)return;releaseStarted=true;
    label();void refresh();startGroups();
    document.addEventListener('ignis:data-ready',()=>{startGroups();void refresh();});
    window.addEventListener('focus',()=>{startGroups();void refresh();});
    window.addEventListener('online',()=>{startGroups();void refresh();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden){startGroups();void refresh();}});
    setInterval(()=>{if(!document.hidden){startGroups();void refresh();}},60000);
  };
})();
