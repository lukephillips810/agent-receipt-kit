import {createHash} from 'node:crypto';

export interface AgentScope {tenantId:string;projectId:string;sessionId:string;taskRevision:string;repositoryRevision:string}
export const AGENT_STATUSES = {
 host_lifecycle:['started','running','completed','cancelled','failed','unavailable','gap','resynced'],
 notification:['requested','accepted','rejected','suppressed'],
 tool_called:['called'],tool_completed:['completed','failed','cancelled','unknown','declined'],
 assessment:['suspected','quiet','abstained','rejected'],route_candidate:['rejected','selected','abstained'],
 resource_read:['read','rejected'],status_read:['read','rejected'],acknowledgement:['acknowledged','rejected'],
 verification_claim:['passed','failed','unknown'],
} as const;
export type AgentReceiptKind=keyof typeof AGENT_STATUSES;
export const AGENT_REASONS=['none','unsupported','unavailable','no_active_turn','turn_mismatch','scope_mismatch','revision_mismatch','expired','revoked','duplicate','capacity','cancelled','host_rejected','host_accepted','unchanged','quiet','no_fit','missing_authority','missing_review','missing_input','refusal_unobserved','ineligible','assessment_available','router_abstained','route_selected','candidate_rejected','tool_failed','host_reported','parse_error','gap','resync','not_configured'] as const;
interface ReceiptBase {
 schemaVersion:1;executionSource:'host-adapter'|'synthetic-adapter';eventId:string;sourceSequence:number;observedAt:string;scopeHash:string;executableSha256:string;
 instanceId:string;sessionId:string;turnId:string;itemId?:string;reason?:typeof AGENT_REASONS[number];causalIds?:string[];
 tool?:string;assessmentId?:string;observationId?:string;resourceId?:string;resourceVersion?:string;contentHash?:string;policyHash?:string;grantId?:string;count?:number;
}
export type AgentReceipt={ [K in AgentReceiptKind]:ReceiptBase & {kind:K;status:typeof AGENT_STATUSES[K][number]} }[AgentReceiptKind];
const tokens=['instanceId','sessionId','turnId','itemId','tool','assessmentId','observationId','resourceId','resourceVersion','grantId'] as const;
const hashes=['eventId','scopeHash','executableSha256','contentHash','policyHash'] as const;
const fields=['executionSource','schemaVersion','sourceSequence','observedAt','kind','status','reason','causalIds','count',...tokens,...hashes];
const token=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,160}$/.test(v)&&!/(?:^|:)(?:sk-|ghp_|github_pat_|xox[baprs]-|AKIA[0-9A-Z]{16})/i.test(v);
const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const boundedCount=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0&&Number(v)<=1_000_000_000;
export function agentScopeHash(scope:AgentScope):string {
 if(!scope||Object.keys(scope).length!==5||!['tenantId','projectId','sessionId','taskRevision','repositoryRevision'].every(k=>token(scope[k as keyof AgentScope])))throw new Error('invalid_active_host_scope');
 return createHash('sha256').update(JSON.stringify([scope.tenantId,scope.projectId,scope.sessionId,scope.taskRevision,scope.repositoryRevision])).digest('hex');
}
/** Closed metadata grammar. No arguments, result bodies, prose or verification authority. */
export function parseAgentReceipt(value:unknown):AgentReceipt|null {
 if(!value||typeof value!=='object'||Array.isArray(value))return null;const r=value as Record<string,unknown>;
 if(Object.keys(r).some(k=>!fields.includes(k))||r.schemaVersion!==1||!['host-adapter','synthetic-adapter'].includes(String(r.executionSource))||!boundedCount(r.sourceSequence)||typeof r.observedAt!=='string'||r.observedAt.length>32)return null;
 if(!Number.isFinite(Date.parse(r.observedAt))||new Date(r.observedAt).toISOString()!==r.observedAt)return null;
 if(!Object.hasOwn(AGENT_STATUSES,String(r.kind))||!(AGENT_STATUSES[r.kind as AgentReceiptKind] as readonly unknown[]).includes(r.status))return null;
 if(['eventId','scopeHash','executableSha256'].some(k=>!hash(r[k]))||['instanceId','sessionId','turnId'].some(k=>!token(r[k])))return null;
 if(tokens.some(k=>r[k]!==undefined&&!token(r[k]))||hashes.some(k=>r[k]!==undefined&&!hash(r[k])))return null;
 if(r.reason!==undefined&&!AGENT_REASONS.includes(r.reason as typeof AGENT_REASONS[number]))return null;
 if(r.count!==undefined&&!boundedCount(r.count))return null;
 if(r.causalIds!==undefined&&(!Array.isArray(r.causalIds)||r.causalIds.length>16||r.causalIds.some(v=>!token(v))))return null;
 if(['tool_called','tool_completed'].includes(String(r.kind))&&(!r.itemId||!r.tool))return null;
 if(r.kind==='resource_read'&&(!r.resourceId||!r.resourceVersion))return null;
 if(r.kind==='acknowledgement'&&!r.assessmentId)return null;
 if((r.resourceId===undefined)!==(r.resourceVersion===undefined))return null;
 return r as unknown as AgentReceipt;
}

/** In-memory bounded observation log. It does not authenticate producers or grant permissions. */
export class ReceiptLedger {
 private readonly events = new Map<string, AgentReceipt>();
 readonly scope: AgentScope;
 readonly capacity: number;
 readonly ttlMs: number;
 constructor(scope: AgentScope, capacity = 1000, ttlMs = 86_400_000) {
  this.capacity=capacity; this.ttlMs=ttlMs;
  this.scope = Object.freeze({...scope}); agentScopeHash(this.scope);
  if (!Number.isSafeInteger(capacity) || capacity < 1 || !Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error('invalid_limits');
 }
 append(value: unknown, now = Date.now()): 'recorded' | 'duplicate' | 'capacity' {
  if(!Number.isFinite(now)) throw new Error('invalid_clock');
  const r = parseAgentReceipt(value);
  if(!r || r.scopeHash !== agentScopeHash(this.scope) || r.sessionId !== this.scope.sessionId) throw new Error('invalid_scope_or_receipt');
  if(Date.parse(r.observedAt)>now || Date.parse(r.observedAt)<=now-this.ttlMs) throw new Error('expired_or_future_receipt');
  for(const [id,event] of this.events) if(Date.parse(event.observedAt)<=now-this.ttlMs) this.events.delete(id);
  if(this.events.has(r.eventId)) {
   if(canonical(this.events.get(r.eventId)) !== canonical(r)) throw new Error('conflicting_event_id');
   return 'duplicate';
  }
  if(this.events.size>=this.capacity) return 'capacity';
  this.events.set(r.eventId,structuredClone(r)); return 'recorded';
 }
 snapshot(now = Date.now()): AgentReceipt[] {
  if(!Number.isFinite(now)) throw new Error('invalid_clock');
  return [...this.events.values()].filter(r=>Date.parse(r.observedAt)>now-this.ttlMs && Date.parse(r.observedAt)<=now).map(r=>structuredClone(r));
 }
}
function canonical(value: unknown): string {
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value!==null && typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
 return JSON.stringify(value);
}
