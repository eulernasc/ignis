import {buildSyntheticRequest,parseKumoResponse,KUMO_ENDPOINT} from './kumo.mjs';
const payload=buildSyntheticRequest();
if(!process.argv.includes('--live')){
  console.log(JSON.stringify(payload,null,2));
}else{
  if(process.env.IGNIS_KUMO_ALLOW_SYNTHETIC!=='yes'||!process.env.NVIDIA_API_KEY)throw new Error('Teste real requer autorização explícita e chave NVIDIA em variável de ambiente.');
  const r=await fetch(KUMO_ENDPOINT,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),headers:{Authorization:'Bearer '+process.env.NVIDIA_API_KEY,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(payload)});
  if(!r.ok)throw new Error('Kumo HTTP '+r.status);
  console.log(JSON.stringify(parseKumoResponse(await r.json(),payload.predict.instance_table.rows.length),null,2));
}
