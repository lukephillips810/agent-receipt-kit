import {test} from 'node:test';
import assert from 'node:assert/strict';
import {agentScopeHash,parseAgentReceipt,ReceiptLedger} from './receipts.ts';
const scope={tenantId:'synthetic',projectId:'demo',sessionId:'session-1',taskRevision:'task-1',repositoryRevision:'rev-1'};
const now=Date.parse('2026-01-01T00:00:00.000Z');
const receipt={schemaVersion:1,executionSource:'synthetic-adapter',eventId:'a'.repeat(64),sourceSequence:0,observedAt:new Date(now).toISOString(),scopeHash:agentScopeHash(scope),executableSha256:'b'.repeat(64),instanceId:'adapter-1',sessionId:'session-1',turnId:'turn-1',kind:'tool_completed',status:'completed',itemId:'item-1',tool:'synthetic-check'};
test('accepts metadata and rejects free-form transcript fields',()=>{
 assert.ok(parseAgentReceipt(receipt));assert.equal(parseAgentReceipt({...receipt,output:'private text'}),null);
});
test('scope is bound to revision and session',()=>{
 const ledger=new ReceiptLedger(scope);assert.throws(()=>ledger.append({...receipt,sessionId:'other'},now));
 assert.notEqual(agentScopeHash(scope),agentScopeHash({...scope,taskRevision:'next'}));
});
test('deduplicates identical events and rejects conflicting event IDs',()=>{
 const ledger=new ReceiptLedger(scope);assert.equal(ledger.append(receipt,now),'recorded');assert.equal(ledger.append({...receipt},now),'duplicate');
 assert.throws(()=>ledger.append({...receipt,status:'failed'},now),/conflicting/);
});
test('future and expired events are rejected',()=>{
 const ledger=new ReceiptLedger(scope);assert.throws(()=>ledger.append(receipt,now-1));assert.throws(()=>ledger.append(receipt,now+86400000));
});
test('capacity is bounded and expired entries are reclaimed',()=>{
 const ledger=new ReceiptLedger(scope,1,100);ledger.append(receipt,now);
 const next={...receipt,eventId:'c'.repeat(64),observedAt:new Date(now+1).toISOString()};
 assert.equal(ledger.append(next,now+1),'capacity');
 assert.equal(ledger.append({...next,observedAt:new Date(now+101).toISOString()},now+101),'recorded');
});
test('caller mutations cannot rewrite stored observations',()=>{
 const ledger=new ReceiptLedger(scope);const input={...receipt};ledger.append(input,now);input.status='failed';
 const result=ledger.snapshot(now);result[0].status='failed';assert.equal(ledger.snapshot(now)[0].status,'completed');
});
test('status kinds and timestamps are exact',()=>{
 for(const bad of [{status:'approved'},{observedAt:'2026-01-01'},{sourceSequence:NaN},{kind:'__proto__'},{tool:undefined}])assert.equal(parseAgentReceipt({...receipt,...bad}),null);
});
test('reordered fields are duplicates and nonfinite clocks fail',()=>{
 const ledger=new ReceiptLedger(scope);ledger.append(receipt,now);assert.equal(ledger.append(Object.fromEntries(Object.entries(receipt).reverse()),now),'duplicate');assert.throws(()=>ledger.snapshot(NaN));
});
