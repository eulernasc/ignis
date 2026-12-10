export const LAB_PROJECT = 'demo-ignis-predictive-lab';
export const LAB_HOST = '127.0.0.1:8088';
export const LIMITS = Object.freeze({pesada:90,leve:93,maquinas:95});
export function requireEmulator(env) {
  if (env.FIRESTORE_EMULATOR_HOST !== LAB_HOST ||
      env.GCLOUD_PROJECT !== LAB_PROJECT ||
      (env.GOOGLE_CLOUD_PROJECT && env.GOOGLE_CLOUD_PROJECT !== LAB_PROJECT) ||
      env.GOOGLE_APPLICATION_CREDENTIALS) {
    throw new Error('Ambiente recusado: use somente o emulador demo local, sem credenciais.');
  }
  return 'http://' + LAB_HOST;
}
const assets = Object.freeze([
  {id:'SIM-P01',group:'pesada',operation:'Operação fictícia A',meta:1.65,activity:420,trend:-0.007},
  {id:'SIM-P02',group:'pesada',operation:'Operação fictícia B',meta:1.80,activity:390,trend:0},
  {id:'SIM-L01',group:'leve',operation:'Operação fictícia A',meta:11.5,activity:120,trend:-0.004},
  {id:'SIM-L02',group:'leve',operation:'Operação fictícia B',meta:12,activity:140,trend:0.001},
  {id:'SIM-M01',group:'maquinas',operation:'Operação fictícia A',meta:12,activity:8,trend:-0.005},
  {id:'SIM-M02',group:'maquinas',operation:'Operação fictícia B',meta:14,activity:9,trend:0}
]);
export function generateSynthetic() {
  const rows=[];
  for (let day=0;day<42;day++) {
    for (const [i,a] of assets.entries()) {
      const date=new Date(Date.UTC(2026,8,1+day)).toISOString().slice(0,10);
      const factor=1.04+a.trend*day+0.018*Math.sin(day+i);
      const activity=a.activity+(day%5);
      const liters=a.group==='maquinas' ? activity*a.meta/factor : activity/(a.meta*factor);
      rows.push({source:'synthetic',date,id:a.id,group:a.group,operation:a.operation,meta:a.meta,activity,liters});
    }
  }
  return rows;
}
export function summarize(rows) {
  const groups=new Map();
  for (const r of rows) {
    if(r.source!=='synthetic'||!/^SIM-[PLM][0-9]{2}$/.test(r.id)||!Object.hasOwn(LIMITS,r.group)||
      ![r.meta,r.activity,r.liters].every(x=>Number.isFinite(x)&&x>0)) throw new Error('Registro fora do contrato sintético.');
    let a=groups.get(r.id);
    if(!a){a={id:r.id,group:r.group,operation:r.operation,activity:0,liters:0,weightedMeta:0,count:0};groups.set(r.id,a);}
    if(a.group!==r.group||a.operation!==r.operation) throw new Error('Cadastro sintético inconsistente.');
    a.activity+=r.activity;a.liters+=r.liters;a.weightedMeta+=r.meta*r.liters;a.count++;
  }
  return Array.from(groups.values(),a=>{
    const meta=a.weightedMeta/a.liters;
    const actual=a.group==='maquinas'?a.liters/a.activity:a.activity/a.liters;
    const efficiency=100*(a.group==='maquinas'?meta/actual:actual/meta);
    return {...a,meta,actual,efficiency,limit:LIMITS[a.group],unit:a.group==='maquinas'?'L/h':'km/L'};
  }).sort((a,b)=>a.efficiency-b.efficiency);
}
