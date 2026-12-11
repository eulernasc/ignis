// UI adapter for experimental ADM-only page. No automatic download or persistence.
import {buildForecastInput,reconcilePredictions} from './local-shadow.mjs?v=2026.12.11.4';
export function createProspectiveController({authorized,getInput,today,crypto=globalThis.crypto}){
 let batch=null;
 const guard=()=>{if(!authorized())throw Error('Sessão ADM e autorização indisponíveis');};
 const now=()=>today();
 return Object.freeze({
  async capture(){
   guard();batch=null;const data=await buildForecastInput(getInput(),{asOf:now(),crypto});guard();
   batch=data;
   return {capturedOn:data.snapshot.capturedOn,targetStart:data.snapshot.targetStart,targetEnd:data.snapshot.targetEnd,eligible:data.forecast.query.length,train:data.forecast.train.length,calibration:data.forecast.calibration.length};
  },
  exportPart(kind){
   guard();if(!batch||!['snapshot','forecast'].includes(kind))throw Error('Capture primeiro');
   if(now()!==batch.snapshot.capturedOn)throw Error('Captura antiga; gere novamente antes da previsão');
   return {name:kind==='snapshot'?'ignis-chave-conciliacao-privada.json':'ignis-previsao-entrada-privada.json',content:JSON.stringify(batch[kind])};
  },
  async evaluate(snapshot,scores){
   guard();const result=await reconcilePredictions(snapshot,scores,getInput(),{asOf:now(),crypto});guard();
   return result;
  },
  clear(){batch=null;}
 });
}
