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
  const root=points.find(p=>p.type==="deliverable");
  for (let i=0; i<points.length; i++) for (let j=i+1; j<points.length; j++) {
    const a=points[i], b=points[j];
    if (a.id===b.id) continue;
    const reason = (a.id===root?.id && ["feature","constraint"].includes(b.type)) || (b.id===root?.id && ["feature","constraint"].includes(a.type))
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
  const used=new Set<string>();
  const ask=(side:"Client"|"Developer",point:string,concern:string)=>{if(!used.has(concern)){used.add(concern);out.push({side,point,concern})}};
  for (const c of brief.conflicts.filter(c=>!c.resolved)) ask("Developer",c.summary,c.resolutionQuestion);
  for (const p of brief.points) {
    if (p.label!=="Confirmed") ask("Developer",p.text,p.question?.text ?? "What exact outcome and evidence would close this gap?");
    const t=p.text.toLowerCase();
    if (p.type==="budget") ask("Developer",p.text,"Does the amount include tax, third-party fees, hosting renewals and post-launch support?");
    else if (/\b(?:revision|revisions|iteration|iterations)\b/.test(t)) ask("Developer",p.text,"Which feedback counts as a revision versus a new feature, and who approves extra work?");
    else if (/\b(?:checkout|payment|order|ordering|cart)\b/.test(t)) ask("Developer",p.text,"Which payment or ordering methods are in scope, and what happens when payment fails or an order is cancelled?");
    else if (/\b(?:reservations?|reserve|bookings?|appointments?)\b/.test(t)) ask("Client",p.text,"How should availability, cancellations, no-shows and double bookings be handled?");
    else if (/\b(?:admin|dashboard)\b/.test(t)) ask("Developer",p.text,"Which roles can access the dashboard, and which records can each role create, edit or export?");
    else if (/\b(?:login|account|membership|auth|profile|loyalty)\b/.test(t)) ask("Developer",p.text,"What account data is required, how is access granted, and how are password recovery and deletion handled?");
    else if (/\b(?:menu|catalog|catalogue|products?)\b/.test(t)) ask("Client",p.text,"Who maintains the items, prices and availability after launch, and is a search or filter needed?");
    else if (p.type==="date") ask("Developer",p.text,"Which review and asset milestones must happen before the committed launch date?");
    else if (p.type==="content") ask("Developer",p.text,"What file formats and usage rights are expected, and what happens if the assets arrive late?");
    else if (/\b(?:premium|minimal|design|modern|brand|style)\b/.test(t)) ask("Client",p.text,"What examples, brand assets and design checkpoints define an acceptable visual outcome?");
    else if (p.type==="responsibility") ask("Developer",p.text,"Who has final sign-off, and how quickly will consolidated feedback be returned?");
    else if (p.type==="deliverable") ask("Client",p.text,"Which devices, browsers and environments must this deliverable support?");
    else if (p.type==="feature") ask("Client",p.text,"What normal, empty and error states should be demonstrated to accept this feature?");
  }
  if (brief.points.length) ask("Client","Handover","Who owns the final assets, source files, access and post-launch support?");
  return out.slice(0,20);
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

/** Portable return link is intentionally readable and unencrypted. No network
 * request occurs when parsing a response; importing remains an explicit step. */
export function encodeResponse(response: ClientResponse): string {
  return encodePacketData(ClientResponseSchema.parse(response));
}
export function responseInput(raw: string): string {
  const text=raw.trim();
  if(text.startsWith("{"))return text;
  let hash=text;
  if(/^https?:\/\//i.test(text))hash=new URL(text).hash;
  const encoded=hash.startsWith("#response=")?hash.slice(10):"";
  if(!encoded||encoded.length>150000)throw Error("Paste a valid returned review link or response file.");
  const parsed=ClientResponseSchema.parse(JSON.parse(decodePacketData(encoded)));
  return JSON.stringify(parsed);
}
function encodePacketData(value:unknown):string {
  const bytes=new TextEncoder().encode(JSON.stringify(value));let binary="";
  for(const byte of bytes)binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
function decodePacketData(encoded:string):string {
  const binary=atob(encoded.replace(/-/g,"+").replace(/_/g,"/"));
  return new TextDecoder().decode(Uint8Array.from(binary,c=>c.charCodeAt(0)));
}

export function encodePacket(packet: ClientPacket): string {
  return encodePacketData(packet);
}
export function decodePacket(encoded: string): ClientPacket {
  if(encoded.length>150_000) throw new Error("Review packet too large.");
  return ClientPacketSchema.parse(JSON.parse(decodePacketData(encoded)));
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
