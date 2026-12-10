import {generateSynthetic} from '../lab-core.mjs';
export function syntheticSnapshot(){
  const rows=generateSynthetic().map((r,i)=>({id:'SIM-EVENT-'+i,placa:r.id,data:r.date,availableAt:new Date(Date.parse(r.date)+86400000).toISOString().slice(0,10),periodoId:r.date.slice(0,7),grupo:r.group,operacao:r.operation,litros:r.liters,horas:r.activity,metaIdeal:r.meta}));
  const assets=[...new Map(rows.map(r=>[r.placa,{placa:r.placa}])).values()];
  const docs=new Map([
    ['dados_v4',{_storageVersion:4,_abastVersion:'sim',_abastChunks:2,_abastCount:rows.length,_abastPatches:[],_maqVersion:'sim',_maqChunks:1}],
    ['v4_abast_sim_0',{version:'sim',chunk:0,registros:rows.slice(0,126)}],
    ['v4_abast_sim_1',{version:'sim',chunk:1,registros:rows.slice(126)}],
    ['v4_maq_sim_0',{version:'sim',chunk:0,registros:assets}]
  ]);
  return {source:'synthetic',docs};
}
