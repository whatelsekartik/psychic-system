import assert from "node:assert/strict";
import { runSelfTests } from "../src/lib/selftest";
import { verifyBrief } from "../src/lib/engine";
import { makePoint, type Brief } from "../src/lib/types";
import { applyClientReply } from "../src/lib/patch";
import { quoteVerdict, compareScope, proposalDraft } from "../src/lib/scope";
import { mockExtract } from "../src/lib/mock";
import { guardRequest } from "../src/lib/request-guard";

const report = runSelfTests();
console.log(`${report.passed}/${report.total} original self-tests passed`);
if (report.failed) console.dir(report, { depth: 5 });
assert.equal(report.failed, 0);

const neg = verifyBrief("We don't need customer login.", [
  makePoint({ id:"neg", type:"feature", label:"Confirmed", text:"Customer login", quote:"customer login" }),
])[0];
assert.equal(neg.label, "Unclear");
const budget = makePoint({ id:"budget", type:"budget", text:"Budget not stated", label:"Missing", question:{ text:"What is the budget?", reason:"quote", priority:2 } });
const brief: Brief = { points:[budget], conflicts:[] };
for (const reply of ["We'll discuss the budget later.", "What is the budget?", "Budget not set"]) {
  const r = applyClientReply(brief, "", reply, verifyBrief(reply, mockExtract(reply)));
  assert.equal(r.brief.points[0].label, "Missing", reply);
}
const reply = "Budget is ₹20,000.";
const r = applyClientReply(brief, "", reply, verifyBrief(reply,mockExtract(reply)), "reply-1");
assert.equal(r.brief.points[0].label, "Confirmed");
assert.equal(r.brief.points[0].text, reply);
assert.equal(r.brief.points[0].sourceId, "reply-1");
const previous = r.brief;
const newReply = "Budget is ₹10,000.";
const changed = applyClientReply(previous, "", newReply, verifyBrief(newReply,mockExtract(newReply)), "reply-2");
assert.equal(changed.brief.points[0].text, reply);
assert.ok(changed.brief.points.some(p => p.label === "Unclear" && p.text === newReply));
assert.equal(quoteVerdict(brief).status,"Blocked");
const scope = { points: [
  makePoint({id:"d",type:"deliverable",text:"Website",label:"Confirmed",verification:"reviewed"}),
  makePoint({id:"b",type:"budget",text:"Budget ₹20,000",label:"Confirmed",verification:"reviewed"}),
  makePoint({id:"t",type:"date",text:"Delivery January 10",label:"Confirmed",verification:"reviewed"}),
  makePoint({id:"o",type:"responsibility",text:"Client provides copy",label:"Confirmed",verification:"reviewed"}),
], conflicts:[] } satisfies Brief;
assert.equal(quoteVerdict(scope).status,"Ready to quote");
assert.equal(quoteVerdict(scope,true).status,"Blocked");
const baseline = {version:1, createdAt:"2027-01-01",brief: structuredClone(scope),source:"Website"};
const next = structuredClone(scope); next.points[0].text = "Website and mobile app";
assert.equal(compareScope(baseline,next)[0].kind,"Changed");
assert.equal(compareScope(baseline,scope).length,0);
assert.match(proposalDraft(baseline),/Not a client signature/);
assert.equal(guardRequest(new Request("http://localhost",{headers:{"content-length":"1000001"}}))?.status,413);
console.log("Evidence, budget, change tracking, readiness and guard regression tests passed.");

// Product workflow: actual portable review round trip and explicit delivery gates.
import { createPacket, encodePacket, decodePacket, parseResponse, emptyNegotiation, deliveryGate, impactedPoints, challengeBrief } from "../src/lib/negotiation";
const packet=createPacket("review-1","Bakery ₹",scope,baseline);
assert.deepEqual(decodePacket(encodePacket(packet)),packet);
const response={protocol:"briefready-response-v1",packetId:packet.id,project:packet.project,version:packet.version,name:"Client",at:"2027-01-01T09:00:00Z",answers:[],decision:"Approve",note:"Agreed"};
assert.equal(parseResponse(JSON.stringify(response),packet).decision,"Approve");
assert.throws(()=>parseResponse(JSON.stringify({...response,packetId:"wrong"}),packet));
assert.throws(()=>parseResponse(JSON.stringify({...response,answers:[{id:"unknown",text:"Yes"}]}),packet));
const clarify=createPacket("review-2","Bakery ₹",scope);
assert.throws(()=>parseResponse(JSON.stringify({...response,packetId:clarify.id,version:null}),clarify));
const negotiation=emptyNegotiation();
assert.ok(deliveryGate(scope,baseline,negotiation).length);
negotiation.reviews.push({packet,responses:[parseResponse(JSON.stringify(response),packet)]});
assert.ok(deliveryGate(scope,baseline,negotiation).some(b=>b.includes("Verify")));
negotiation.criteria.push({id:"c1",pointId:"d",text:"Open page on desktop and mobile",result:"Pass",evidence:"QA record"});
assert.deepEqual(deliveryGate(scope,baseline,negotiation),[]);
negotiation.criteria[0].evidence="";
assert.ok(deliveryGate(scope,baseline,negotiation).length);
const deps=[makePoint({id:"p1",type:"feature",text:"Checkout",label:"Confirmed"}),makePoint({id:"p2",type:"deliverable",text:"Website",label:"Confirmed"}),makePoint({id:"p3",type:"content",text:"Catalog",label:"Confirmed"})];
assert.deepEqual(new Set(impactedPoints("Change checkout",deps,[{from:"p2",to:"p3",reason:"manual",confirmed:true},{from:"p1",to:"p2",reason:"manual",confirmed:true}])),new Set(["p1","p2","p3"]));
assert.ok(challengeBrief({points:deps,conflicts:[]}).length>0);
console.log("Scope dependency propagation, portable client review and delivery-gate tests passed.");
