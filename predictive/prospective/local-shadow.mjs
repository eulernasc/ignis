/* IGNIS prospectivo: exclusivamente em memória. Sem rede, Firebase, armazenamento ou download automático.
 * O chamador deve manter os snapshots em ambiente corporativo aprovado. */
const DAY=86400000;
const LIMIT=Object.freeze({pesada:90,leve:93,maquinas:95});
const ISO=d=>new Date(d*DAY).toISOString().slice(0,10);
const norm=v=>String(v??'').trim().toUpperCase();
function day(v){let s=String(v??'').trim();const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);if(m)s=m[3]+'-'+m[2]+'-'+m[1];if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const t=Date.parse(s+'T00:00:00Z');return Number.isFinite(t)&&ISO(t/DAY)===s?t/DAY:null;}
function group(r){const t=String(r?.tipoIgnis||'').trim().toLowerCase();return t==='pesada'||t==='leve'?t:['maquina','trator'].includes(t)?'maquinas':'';}
function forklift(r){return /^EMP/i.test(norm(r?.placa))||/empilhadeira|moffett/i.test([r?.tipoIgnis,r?.tipo,r?.modelo,r?.categoria].join(' '));}
function read(input,cut){
 const rows=Array.isArray(input?.abastecimentos)?input.abastecimentos:[],periods=input?.semanas||{};
 const forks=new Set(rows.concat(Array.isArray(input?.maquinas)?input.maquinas:[]).filter(forklift).map(r=>norm(r.placa)));
 const all=new Map(),invalid=new Set();
 for(const r of rows){
   const plate=norm(r?.placa);if(!plate||forks.has(plate))continue;
   const p=periods[r?.periodoId],a=day(p?.dataIni),b=day(p?.dataFim),event=day(r?.data),available=day(p?.importedAt);
   // Only records from closed periods; exclude same-day import because time is unavailable.
   if(a===null||b===null||b<a){invalid.add(plate);continue;}
   if(b>=cut||available===null||available>=cut)continue;
   const g=group(r),op=norm(r.operacao),fuel=norm(r.combustivel),l=Number(r.litros),h=Number(r.horas),m=Number(r.metaIdeal);
   const valid=b-a<31&&event!==null&&event>=a&&event<=b&&available>=b&&g&&op&&fuel&&fuel!=='MISTO'&&r.operacaoMista!==true&&[l,h,m].every(x=>Number.isFinite(x)&&x>0);
   const efficiency=valid?100*(g==='maquinas'?m/(l/h):(h/l)/m):null;
   if(!all.has(plate))all.set(plate,[]);
   all.get(plate).push({a,b,available,g,op,fuel,h,efficiency,valid:!!valid&&Number.isFinite(efficiency)&&efficiency>0});
 }
 for(const [plate,arr] of all){
   if(invalid.has(plate)){all.delete(plate);continue;}
   arr.sort((a,b)=>a.a-b.a||a.b-b.b);
   const bad=new Set();let cluster=[],end=-Infinity;
   function flush(){if(cluster.length>1)for(const x of cluster)bad.add(x);cluster=[];}
   for(const r of arr){if(r.a>end){flush();end=r.b;}else end=Math.max(end,r.b);cluster.push(r);}
   flush();
   all.set(plate,arr.filter(r=>r.valid&&!bad.has(r)));
 }
 return all;
}
function hex(a){return Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('');}
function unhex(s){if(typeof s!=='string'||!/^[a-f0-9]{64}$/.test(s))throw Error('chave inválida');return Uint8Array.from(s.match(/../g),x=>parseInt(x,16));}
async function keyFor(secret,crypto){return crypto.subtle.importKey('raw',unhex(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);}
async function token(key,value,crypto){return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)));}
function features(history,cut){
 const recent=history.at(-1),prior=history.at(-2);
 if(!recent||!prior||cut-recent.b>28||recent.a-prior.b>28||recent.g!==prior.g||recent.op!==prior.op||recent.fuel!==prior.fuel)return null;
 const comparable=history.filter(r=>r.g===recent.g&&r.op===recent.op&&r.fuel===recent.fuel);
 const lim=LIMIT[recent.g],v=comparable.map(r=>r.efficiency-lim),n=v.length;
 const avg=v.reduce((a,b)=>a+b,0)/n,vol=Math.sqrt(v.reduce((s,x)=>s+(x-avg)**2,0)/n),margin=recent.efficiency-lim,delta=recent.efficiency-prior.efficiency;
 const weighted=comparable.reduce((s,r)=>s+(r.efficiency-lim)*(r.b-r.a+1),0)/comparable.reduce((s,r)=>s+r.b-r.a+1,0);
 const x=[margin,delta,prior.efficiency-lim,cut-recent.b,recent.a-prior.b,recent.b-recent.a+1,prior.b-prior.a+1,recent.g==='pesada'?1:0,recent.g==='leve'?1:0,n,avg,vol,weighted,v.filter(x=>x<0).length/n,Math.min(...v),Math.max(...v),margin-avg];
 if(!x.every(Number.isFinite))return null;
 return {recent,x:x.map(v=>Math.round(v*1000)/1000),persistence:margin<0,trend:margin+delta<0};
}
export const FEATURES=Object.freeze('margin delta prior_margin age gap duration prior_duration heavy light history_count history_mean history_volatility history_weighted history_low_fraction history_min history_max margin_vs_history'.split(' '));
export async function capture(input,{asOf,crypto=globalThis.crypto}={}){
 const cut=day(asOf);if(cut===null||!crypto?.subtle)throw Error('data ou criptografia indisponível');
 // Next Monday, strictly future. Capture uses today's available data, not Sunday as a fabricated cutoff.
 const dow=new Date(cut*DAY).getUTCDay(),start=cut+((8-dow)%7||7),end=start+6;
 const all=read(input,cut),secret=hex(crypto.getRandomValues(new Uint8Array(32))),key=await keyFor(secret,crypto);
 const rows=[];let excluded=0;
 for(const [plate,arr] of all){
   const h=arr.filter(r=>r.b>=cut-90),f=features(h,cut);
   if(!f){excluded++;continue;}
   rows.push({id:await token(key,'asset|'+plate,crypto),signature:await token(key,JSON.stringify([f.recent.g,f.recent.op,f.recent.fuel]),crypto),x:f.x,persistence:f.persistence,trend:f.trend});
 }
 if(!rows.length)throw Error('Nenhum histórico suficiente');
 // Key is kept with the private snapshot for later matching: pseudonymized, NOT anonymous.
 return {schema:'ignis-prospective-v1',source:'current_snapshot_only',capturedOn:ISO(cut),targetStart:ISO(start),targetEnd:ISO(end),features:[...FEATURES],secret,excluded,rows};
}
export async function reconcile(snapshot,input,{asOf,crypto=globalThis.crypto}={}){
 const captured=day(snapshot?.capturedOn),start=day(snapshot?.targetStart),end=day(snapshot?.targetEnd),cut=day(asOf);
 if(snapshot?.schema!=='ignis-prospective-v1'||snapshot.source!=='current_snapshot_only'||captured===null||start===null||end===null||cut===null||start<=captured||start-captured>7||end-start!==6||new Date(start*DAY).getUTCDay()!==1||cut<=end||JSON.stringify(snapshot.features)!==JSON.stringify(FEATURES))throw Error('snapshot ou período inválido');
 if(!Array.isArray(snapshot.rows)||snapshot.rows.length>100000||!snapshot.rows.length)throw Error('amostra inválida');
 const seen=new Set();for(const r of snapshot.rows){if(!r||!/^[a-f0-9]{64}$/.test(r.id)||seen.has(r.id)||!/^[a-f0-9]{64}$/.test(r.signature)||!Array.isArray(r.x)||r.x.length!==FEATURES.length||!r.x.every(Number.isFinite)||typeof r.persistence!=='boolean'||typeof r.trend!=='boolean')throw Error('registro inválido');seen.add(r.id);}
 const key=await keyFor(snapshot.secret,crypto),all=read(input,cut),outcomes=new Map();
 for(const [plate,arr] of all){
   const target=arr.find(r=>r.a===start&&r.b===end);
   if(!target)continue;
   outcomes.set(await token(key,'asset|'+plate,crypto),{signature:await token(key,JSON.stringify([target.g,target.op,target.fuel]),crypto),actual:target.efficiency<LIMIT[target.g]});
 }
 const pairs=[];let missing=0,changed=0;
 for(const r of snapshot.rows){const o=outcomes.get(r.id);if(!o){missing++;continue;}if(o.signature!==r.signature){changed++;continue;}pairs.push({id:r.id,actual:o.actual,persistence:r.persistence,trend:r.trend});}
 const metrics=key=>{let tp=0,fp=0,fn=0,tn=0;for(const r of pairs){if(r[key]){if(r.actual)tp++;else fp++;}else if(r.actual)fn++;else tn++;}return {n:pairs.length,tp,fp,fn,tn,precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null};};
 return {schema:'ignis-prospective-outcomes-v1',capturedOn:snapshot.capturedOn,targetStart:snapshot.targetStart,targetEnd:snapshot.targetEnd,evaluatedOn:ISO(cut),predicted:snapshot.rows.length,labeled:pairs.length,missing,changed,metrics:{persistence:metrics('persistence'),trend:metrics('trend')},pairs};
}
