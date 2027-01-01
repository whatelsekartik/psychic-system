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
