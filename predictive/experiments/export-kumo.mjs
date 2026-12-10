import {FEATURE_NAMES,featuresAt,contextAt,labelAt,baseline,demoForecast} from '../models/baseline.mjs';
import {reconstruct} from '../pipeline/history.mjs';
import {syntheticSnapshot} from '../pipeline/synthetic-snapshot.mjs';
import assert from 'node:assert/strict';
const h=reconstruct(syntheticSnapshot()),cutoffs=['2026-09-28','2026-10-05'];
const windows=cutoffs.map(cutoff=>{
  const context=contextAt(h,cutoff);
  assert.equal(new Set(context.map(x=>x.target)).size,2,'Both classes required');
  assert.ok(context.every(x=>x.labelAvailableAt<=cutoff));
  const features=featuresAt(h,cutoff);
  const pick=x=>Object.fromEntries(FEATURE_NAMES.map(k=>[k,x[k]]));
  const query=features.map(pick);
  const labels=features.map(f=>{
    const l=labelAt(h,f,'2026-10-13');
    assert.ok(l);
    return {id:f.id,target:l.target,trend:baseline(f,'trend').alert,persistence:baseline(f,'persistence').alert};
  });
  return {cutoff,context:context.map(x=>({...pick(x),target:x.target==='yes'?1:0})),query,labels};
});
assert.equal(windows.reduce((n,w)=>n+w.query.length,0),12);
console.log(JSON.stringify({source:'synthetic',horizon:7,features:FEATURE_NAMES,windows}));
