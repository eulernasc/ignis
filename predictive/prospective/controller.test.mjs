import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createProspectiveController} from './controller.mjs';
test('ADM guard rejects without accessing data',async()=>{
 let reads=0;
 const c=createProspectiveController({authorized:()=>false,getInput:()=>{reads++;return {};},today:()=> '2026-12-11',crypto:webcrypto});
 await assert.rejects(()=>c.capture());await assert.rejects(()=>c.evaluate({},{}));assert.throws(()=>c.exportPart('forecast'));assert.equal(reads,0);
});
test('No export before capture and no state retained after invalid capture',async()=>{
 const c=createProspectiveController({authorized:()=>true,getInput:()=>({}),today:()=> '2026-12-11',crypto:webcrypto});
 assert.throws(()=>c.exportPart('forecast'));await assert.rejects(()=>c.capture());assert.throws(()=>c.exportPart('snapshot'));c.clear();
});
