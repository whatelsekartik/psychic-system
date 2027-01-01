import { z } from "zod";
import type { Brief, BriefPoint } from "./types";
import type { ScopeBaseline } from "./scope";
import { rankQuestions } from "./engine";

export const StageSchema = z.enum(["Capture", "Understand", "Negotiate", "Lock", "Build", "Verify", "Deliver"]);
export type Stage = z.infer<typeof StageSchema>;
const LinkSchema = z.object({ from: z.string(), to: z.string(), reason: z.string(), confirmed: z.boolean() });
export type ScopeLink = z.infer<typeof LinkSchema>;
const CriterionSchema = z.object({
  id: z.string(), pointId: z.string(), text: z.string(),
  result: z.enum(["Pending", "Pass", "Fail"]), evidence: z.string(),
});
export type Criterion = z.infer<typeof CriterionSchema>;
const OrderSchema = z.object({
  id: z.string(), createdAt: z.string(), baselineVersion: z.number().nullable(),
  request: z.string(), affected: z.array(z.string()), estimate: z.string(), price: z.string(),
  dateImpact: z.string(), status: z.enum(["Draft", "Review", "Accepted", "Declined"]),
});
export type ChangeOrder = z.infer<typeof OrderSchema>;
const JournalSchema = z.object({ id: z.string(), at: z.string(), title: z.string(), detail: z.string(), kind: z.enum(["capture","decision","scope","change","review","delivery","project"]) });
export type JournalEvent = z.infer<typeof JournalSchema>;
const PositionSchema = z.object({ x: z.number(), y: z.number() });

export const ClientPacketSchema = z.object({
  protocol: z.literal("briefready-review-v1"), id: z.string().max(100), project: z.string().max(120),
  version: z.number().int().nullable(), createdAt: z.string(), 
  scope: z.array(z.object({ id:z.string(), type:z.string(), text:z.string().max(2000) })).max(100),
  questions: z.array(z.object({ id:z.string(), text:z.string().max(2000) })).max(100),
});
export type ClientPacket = z.infer<typeof ClientPacketSchema>;
export const ClientResponseSchema = z.object({
  protocol: z.literal("briefready-response-v1"), packetId: z.string().max(100), project: z.string().max(120),
  version: z.number().int().nullable(), name: z.string().min(1).max(120), at: z.string(),
  answers: z.array(z.object({ id:z.string(), text:z.string().max(4000) })).max(100),
  decision: z.enum(["Approve", "Request changes", "Clarification only"]), note: z.string().max(4000),
});
export type ClientResponse = z.infer<typeof ClientResponseSchema>;
const ReviewSchema = z.object({ packet: ClientPacketSchema, responses: z.array(ClientResponseSchema).default([]) });
export type Review = z.infer<typeof ReviewSchema>;

export const NegotiationSchema = z.object({
  stage: StageSchema.default("Capture"),
  links: z.array(LinkSchema).default([]),
  positions: z.record(z.string(), PositionSchema).default({}),
  criteria: z.array(CriterionSchema).default([]),
  orders: z.array(OrderSchema).default([]),
  journal: z.array(JournalSchema).default([]),
  reviews: z.array(ReviewSchema).default([]),
});
export type Negotiation = z.infer<typeof NegotiationSchema>;
export const emptyNegotiation = (): Negotiation => NegotiationSchema.parse({});

export function event(title: string, detail: string, kind: JournalEvent["kind"], id: string, at = new Date().toISOString()): JournalEvent {
  return {id,at,title,detail,kind};
}

const RELATED = [
  /pay|checkout|order|cart|commerce|billing/i,
  /login|account|member|auth|profile/i,
  /copy|photo|logo|asset|content|image/i,
  /launch|deliver|deadline|date|milestone/i,
  /design|style|layout|page|brand/i,
];

export function suggestedLinks(points: BriefPoint[]): ScopeLink[] {
  const out: ScopeLink[] = [];
  for (let i=0; i<points.length; i++) for (let j=i+1; j<points.length; j++) {
    const a=points[i], b=points[j];
    if (a.id===b.id) continue;
    const reason = (a.type==="deliverable" && ["feature","constraint"].includes(b.type)) || (b.type==="deliverable" && ["feature","constraint"].includes(a.type))
      ? "Deliverable / implementation relationship"
      : RELATED.some(re => re.test(a.text) && re.test(b.text)) ? "Shared topic — confirm dependency" : "";
    if (reason) out.push({from:a.id,to:b.id,reason,confirmed:false});
  }
  return out.slice(0,80);
}

export function impactedPoints(request: string, points: BriefPoint[], links: ScopeLink[]): string[] {
  const words = new Set(request.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);
  const stop = new Set(["please","would","could","should","also","need","want","have","with","this","that"]);
  const direct = new Set(points.filter(p => {
    const text = p.text.toLowerCase();
    return RELATED.some(re => re.test(request) && re.test(text)) ||
      (text.match(/[a-z0-9]{4,}/g) ?? []).some(w=>words.has(w) && !stop.has(w));
  }).map(p=>p.id));
  let previous=-1;
  while(previous!==direct.size){
    previous=direct.size;
    for (const link of links.filter(l=>l.confirmed)) {
      if (direct.has(link.from)) direct.add(link.to);
      if (direct.has(link.to)) direct.add(link.from);
    }
  }
  return [...direct];
}

export function challengeBrief(brief: Brief) {
  const out: {side:"Client"|"Developer"; point:string; concern:string}[]=[];
  for (const p of brief.points) {
    if (p.label!=="Confirmed") out.push({side:"Developer",point:p.text,concern:p.question?.text ?? "What exact outcome and evidence would close this gap?"});
    if (p.type==="feature" || p.type==="deliverable") out.push({side:"Client",point:p.text,concern:"How can I verify the result is complete and works in the intended environment?"});
  }
  for (const c of brief.conflicts.filter(c=>!c.resolved)) out.push({side:"Developer",point:c.summary,concern:c.resolutionQuestion});
  if (brief.points.length) out.push({side:"Client",point:"Handover",concern:"Who owns the final assets, source files, access and post-launch support?"});
  return out.slice(0,30);
}

export function createPacket(id:string, project:string, brief:Brief, baseline?:ScopeBaseline): ClientPacket {
  const selected = baseline?.brief ?? brief;
  return ClientPacketSchema.parse({protocol:"briefready-review-v1",id,project,version:baseline?.version??null,createdAt:new Date().toISOString(),
    scope:selected.points.filter(p=>p.label==="Confirmed").map(p=>({id:p.id,type:p.type,text:p.text})),
    questions:rankQuestions(brief.points,brief.conflicts).map(q=>({id:q.key,text:q.text})),
  });
}

export function parseResponse(raw: string, packet: ClientPacket): ClientResponse {
  const response=ClientResponseSchema.parse(JSON.parse(raw));
  if(response.packetId!==packet.id || response.project!==packet.project || response.version!==packet.version) throw new Error("Response belongs to a different review or scope version.");
  const allowed=new Set(packet.questions.map(q=>q.id));
  if(response.answers.some(a=>!allowed.has(a.id)) || new Set(response.answers.map(a=>a.id)).size!==response.answers.length) throw new Error("Invalid or duplicate answer IDs.");
  if(response.decision==="Approve" && packet.version===null) throw new Error("A clarification packet is not a locked scope.");
  return response;
}

export function encodePacket(packet: ClientPacket): string {
  const bytes=new TextEncoder().encode(JSON.stringify(packet));
  let binary="";
  for(const byte of bytes)binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
export function decodePacket(encoded: string): ClientPacket {
  if(encoded.length>150_000) throw new Error("Review packet too large.");
  const binary=atob(encoded.replace(/-/g,"+").replace(/_/g,"/"));
  return ClientPacketSchema.parse(JSON.parse(new TextDecoder().decode(Uint8Array.from(binary,c=>c.charCodeAt(0)))));
}

export function deliveryGate(brief:Brief, baseline:ScopeBaseline|undefined, n:Negotiation) {
  const points=(baseline?.brief??brief).points.filter(p=>p.type==="feature"||p.type==="deliverable");
  const blockers:string[]=[];
  if(!baseline)blockers.push("Lock a scope version");
  if(baseline && !n.reviews.some(r=>r.packet.version===baseline.version && r.responses.at(-1)?.decision==="Approve"))blockers.push("Record client approval of this scope version");
  if(n.orders.some(o=>o.status==="Draft"||o.status==="Review"))blockers.push("Review pending change orders");
  for(const p of points) {
    const criteria=n.criteria.filter(c=>c.pointId===p.id);
    if(!criteria.length || criteria.some(c=>c.result!=="Pass"||!c.evidence.trim()||!c.text.trim())) blockers.push(`Verify: ${p.text}`);
  }
  return blockers;
}
