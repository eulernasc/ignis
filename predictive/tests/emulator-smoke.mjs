import assert from 'node:assert/strict';
import {requireEmulator,LAB_PROJECT} from '../lab-core.mjs';
const root=requireEmulator(process.env);
const url=root+'/v1/projects/'+LAB_PROJECT+'/databases/(default)/documents/predictive_predictions/SIM-P01';
for(const options of [{method:'GET'},{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields:{synthetic:{booleanValue:true}}})}]){
  const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
  assert.equal(r.status,403,options.method+' deveria ser bloqueado pelas regras.');
}
console.log('Emulador demo: leitura e escrita não autenticadas recusadas.');
