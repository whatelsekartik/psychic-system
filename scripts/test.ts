import assert from "node:assert/strict";
import { runSelfTests } from "../src/lib/selftest";
import { verifyBrief } from "../src/lib/engine";
import { makePoint, type Brief, type BriefPoint } from "../src/lib/types";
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

// Endpoint integration: use a fake provider response, never a real API key.
import { POST as extract } from "../src/app/api/extract/route";
import { POST as applyReply } from "../src/app/api/reply/route";
async function testGroq() {
  const envNames = ["Groq_api_key", "GROQ_API_KEY", "GROQ_MODEL", "OPENAI_API_KEY", "GEMINI_API_KEY"] as const;
  const saved = new Map(envNames.map(name => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const fakeKey = "test-only-groq-key";
  const source = "Build a landing page.";
  const reply = "Budget is ₹20,000.";
  let calls = 0;
  let expectedModel = "openai/gpt-oss-20b";
  let providerStatus = 200;
  let rejectStrict = false;
  try {
    for (const name of envNames) delete process.env[name];
    process.env.Groq_api_key = fakeKey;
    process.env.OPENAI_API_KEY = "unused-test-openai-key";
    globalThis.fetch = async (input, init) => {
      calls++;
      assert.equal(String(input), "https://api.groq.com/openai/v1/chat/completions");
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer " + fakeKey);
      const payload = JSON.parse(String(init?.body));
      assert.equal(payload.model, expectedModel);
      if (payload.response_format.type === "json_schema") {
        assert.equal(payload.response_format.json_schema.strict, true);
        const schema = payload.response_format.json_schema.schema;
        assert.deepEqual(schema.required, ["points"]);
        assert.equal(schema.properties.points.items.additionalProperties, false);
        if (rejectStrict) return Response.json({error:{message:fakeKey}}, {status:400});
      } else {
        assert.equal(rejectStrict,true,"Only retry with JSON mode after strict request rejection");
        assert.deepEqual(payload.response_format,{type:"json_object"});
      }
      assert.equal(payload.max_completion_tokens, 3072);
      assert.equal(payload.include_reasoning, false);
      assert.equal(payload.reasoning_effort, "low");
      if (providerStatus !== 200) return new Response("private provider failure "+fakeKey, {status:providerStatus});
      const isReply = payload.messages[1].content.includes("CLIENT REPLY:");
      const point = isReply
        ? {id:"budget",type:"budget",text:reply,label:"Confirmed",quote:reply,question:null}
        : {id:"deliverable",type:"deliverable",text:"Landing page",label:"Confirmed",quote:source,question:null};
      return Response.json({choices:[{message:{content:JSON.stringify({points:[point]})},finish_reason:"stop"}]});
    };
    const request = (path:string, body:unknown) => new Request("http://localhost/api/"+path, {
      method:"POST", headers:{"Content-Type":"application/json","x-forwarded-for":"groq-test"}, body:JSON.stringify(body),
    });
    const extracted = await (await extract(request("extract",{rawText:source}))).json();
    assert.equal(extracted.mode,"groq");
    assert.equal(extracted.model,expectedModel);
    assert.ok(extracted.points.some((p:BriefPoint) => p.quote===source && p.label==="Confirmed"));
    assert.ok(!JSON.stringify(extracted).includes(fakeKey));
    const replied = await (await applyReply(request("reply",{
      currentPoints:extracted.points, replyText:reply, originalText:source, conflicts:extracted.conflicts,
    }))).json();
    assert.equal(replied.mode,"groq");
    assert.ok(replied.brief.points.some((p:BriefPoint) => p.type==="budget" && p.quote===reply && p.label==="Confirmed"));
    assert.ok(!JSON.stringify(replied).includes(fakeKey));
    // Canonical variable name and model override also work.
    delete process.env.Groq_api_key;
    process.env.GROQ_API_KEY = fakeKey;
    expectedModel = "openai/gpt-oss-120b";
    process.env.GROQ_MODEL = expectedModel;
    const canonical = await (await extract(request("extract",{rawText:source}))).json();
    assert.equal(canonical.mode,"groq");
    assert.equal(canonical.model,expectedModel);
    rejectStrict = true;
    const retried = await (await extract(request("extract",{rawText:source}))).json();
    assert.equal(retried.mode,"groq");
    assert.equal(calls,5,"Exactly one same-provider retry on strict schema rejection");
    rejectStrict = false;
    providerStatus = 401;
    const auth = await (await extract(request("extract",{rawText:source}))).json();
    assert.equal(auth.mode,"mock");
    assert.match(auth.note,/HTTP 401: API key rejected/);
    assert.ok(!JSON.stringify(auth).includes(fakeKey));
    assert.equal(calls,6,"Authentication failures must not retry");
    providerStatus = 429;
    const fallback = await (await extract(request("extract",{rawText:source}))).json();
    assert.equal(fallback.mode,"mock");
    assert.match(fallback.note,/HTTP 429: rate limit or quota reached/);
    assert.ok(!JSON.stringify(fallback).includes(fakeKey));
    assert.equal(calls,7,"Groq failure must not send client text to another provider");
    delete process.env.GROQ_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const noKey = await (await extract(request("extract",{rawText:source}))).json();
    assert.equal(noKey.mode,"mock");
    assert.match(noKey.note,/No model key configured/);
    assert.equal(calls,7);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name,value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
  console.log("Groq extraction and reply, strict schema, same-provider retry, sanitized authentication and quota diagnostics, and no-key tests passed.");
}
testGroq().catch(error => { console.error(error); process.exitCode = 1; });

import { detectHeuristicConflicts, commercialRisk, currentConflicts, clarifyExplicitPageConflict, recoverMentionedResponsibilities, rankQuestions } from "../src/lib/engine";
import { makeConflict } from "../src/lib/types";
import { parseJsonObject } from "../src/lib/llm";
import { challengeBrief as challengeSpecific, encodeResponse, responseInput } from "../src/lib/negotiation";
const cafe = "We need a café website. Premium and minimal design. Customers order online. Our budget is around ₹30,000. Unlimited revisions until we're happy.";
const cafePoints=verifyBrief(cafe,[
  makePoint({id:"style",type:"constraint",text:"Minimal",label:"Confirmed",quote:"Premium and minimal design"}),
  makePoint({id:"order",type:"feature",text:"Order online",label:"Confirmed",quote:"Customers order online"}),
  makePoint({id:"cost",type:"budget",text:"Budget around ₹30,000",label:"Confirmed",quote:"Our budget is around ₹30,000"}),
  makePoint({id:"revisions",type:"constraint",text:"Unlimited revisions",label:"Confirmed",quote:"Unlimited revisions until we're happy"}),
]);
assert.ok(verifyBrief(cafe,mockExtract(cafe)).some(p=>p.quote?.includes("Unlimited revisions")&&p.label==="Unclear"));
assert.equal(detectHeuristicConflicts(cafe,cafePoints).length,0,"Visual minimalism is not a single-page requirement");
assert.equal(cafePoints.find(p=>p.id==="cost")?.label,"Unclear");
assert.equal(cafePoints.find(p=>p.id==="revisions")?.label,"Unclear");
assert.equal(commercialRisk("budget","Our approved maximum is ₹30,000."),null);
assert.equal(commercialRisk("constraint","No unlimited revisions; two rounds."),null);
const explicitText="Only one page. Customers order online.";
const explicit=verifyBrief(explicitText,[makePoint({id:"page",type:"constraint",text:"Only one page",quote:"Only one page",label:"Confirmed"}),makePoint({id:"order",type:"feature",text:"Customers order online",quote:"Customers order online",label:"Confirmed"})]);
const clashing=detectHeuristicConflicts(explicitText,explicit);
assert.equal(clashing.length,1);
const historical=makeConflict({id:"hc_scope_commerce_style_order",summary:"False clash",sideA:{quote:"Premium and minimal design",span:null},sideB:{quote:"Customers order online",span:null},resolutionQuestion:"Which priority?"});
assert.equal(currentConflicts([historical]).length,0);
const decisionText="Separate checkout pages are allowed; online ordering takes priority.";
const decisionQuote="Separate checkout pages are allowed";
const confirmedDecision=verifyBrief(decisionText,[makePoint({id:"conflict:"+clashing[0].id,type:"constraint",text:decisionQuote,quote:decisionQuote,label:"Confirmed"})]);
const applied=applyClientReply({points:explicit,conflicts:clashing},explicitText,decisionText,confirmedDecision,"reply-decision");
assert.equal(applied.brief.conflicts[0].resolved,true);
assert.equal(applied.brief.conflicts[0].resolution?.quote,decisionQuote);
assert.ok(applied.brief.points.some(p=>p.quote===decisionQuote&&p.quoteSource==="reply"));
const ambiguous=verifyBrief("Yes, fine.",[makePoint({id:"conflict:"+clashing[0].id,type:"constraint",text:"Yes, fine.",quote:"Yes, fine.",label:"Confirmed"})]);
assert.equal(applyClientReply({points:explicit,conflicts:clashing},explicitText,"Yes, fine.",ambiguous).brief.conflicts[0].resolved,false);
const risks={points:[...scope.points,makePoint({id:"unbound",type:"constraint",text:"Unlimited revisions",quote:"Unlimited revisions",label:"Confirmed",verification:"verified"})],conflicts:[]};
assert.equal(quoteVerdict(risks).status,"Blocked");
const challenges=challengeSpecific({points:[...cafePoints,makePoint({id:"booking",type:"feature",text:"Reserve tables",label:"Confirmed"})],conflicts:[]});
assert.ok(challenges.some(c=>c.concern.includes("payment")||c.concern.includes("order")));
assert.ok(challenges.some(c=>c.concern.includes("double bookings")));
assert.equal(new Set(challenges.map(c=>c.concern)).size,challenges.length);
assert.deepEqual(parseJsonObject('[{"id":"x"},{"id":"y"}]')?.points,[{id:"x"},{id:"y"}]);
assert.deepEqual(parseJsonObject(JSON.stringify({points:[{text:"Client pasted a ```code``` block"}]}))?.points,[{text:"Client pasted a ```code``` block"}]);
const encodedResponse=encodeResponse(parseResponse(JSON.stringify(response),packet));
assert.deepEqual(JSON.parse(responseInput("https://example.com/#response="+encodedResponse)),parseResponse(JSON.stringify(response),packet));
assert.throws(()=>responseInput("https://example.com/#response=broken!"));
console.log("Commercial-risk, conflict-resolution evidence, contextual challenge, robust JSON parsing and portable return-link regressions passed.");

// Regression from the owner's live test: the provider's paraphrased points
// must not be downgraded merely because the next sentence has a page limit.
const messyCafe="Hey! We need a premium website for our café. Keep it minimal and elegant, with no more than one page. Customers need to browse the menu, reserve tables, order online and pay through checkout. We also need separate pages for each menu category and a customer dashboard. Our budget is around ₹30,000, including hosting and design. We'd love to launch by February 15, but we're flexible. Please allow unlimited revisions until we're happy. We'll provide the photos, but you might have to write the content. We haven't decided who will maintain the website after launch.";
const fromProvider=[
  makePoint({id:"site",type:"deliverable",text:"premium website for café",quote:"Hey! We need a premium website for our café.",label:"Confirmed"}),
  makePoint({id:"style",type:"feature",text:"minimal and elegant design",quote:"Keep it minimal and elegant",label:"Confirmed"}),
  makePoint({id:"limit",type:"constraint",text:"no more than one page",quote:"with no more than one page",label:"Unclear",question:{text:"Do you want one page or additional pages?",reason:"conflicts with other deliverables",priority:1}}),
  makePoint({id:"booking",type:"deliverable",text:"Ordering and booking",quote:"Customers need to browse the menu, reserve tables, order online and pay through checkout",label:"Confirmed"}),
  makePoint({id:"separate",type:"deliverable",text:"Separate category pages",quote:"We also need separate pages for each menu category and a customer dashboard",label:"Confirmed"}),
  makePoint({id:"budget",type:"budget",text:"Around ₹30,000",quote:"Our budget is around ₹30,000, including hosting and design",label:"Confirmed"}),
  makePoint({id:"deadline",type:"date",text:"February 15",quote:"We'd love to launch by February 15, but we're flexible",label:"Confirmed"}),
  makePoint({id:"revisions",type:"feature",text:"Unlimited revisions until happy",quote:"Please allow unlimited revisions until we're happy",label:"Unclear",question:{text:"How many rounds?",reason:"Unlimited revisions is vague",priority:1}}),
  makePoint({id:"content",type:"responsibility",text:"Studio writes content",quote:"you might have to write the content",label:"Unclear",question:{text:"Who writes content?",reason:"Ownership uncertain",priority:1}}),
  makePoint({id:"maintain",type:"responsibility",text:"post-launch maintenance",label:"Missing",question:{text:"Who will maintain the website?",reason:"Owner unclear",priority:1}}),
];
const verifiedCafe=verifyBrief(messyCafe,recoverMentionedResponsibilities(messyCafe,fromProvider));
const direct=detectHeuristicConflicts(messyCafe,verifiedCafe);
assert.equal(direct.length,1,"Only the literal page-count contradiction is a conflict");
assert.match(direct[0].id,/scope_page_count/);
assert.match(direct[0].sideB.quote,/separate pages/);
const normalizedCafe=clarifyExplicitPageConflict(messyCafe,verifiedCafe,direct);
for(const id of ["site","style","limit","booking","separate"]){
  const p=normalizedCafe.find(p=>p.id===id)!;
  assert.equal(p.label,"Confirmed",id);assert.equal(p.negationRisk,false,id);assert.equal(p.verification,"verified",id);
}
for(const id of ["budget","deadline","revisions","content","maintain"]){
  const p=normalizedCafe.find(p=>p.id===id)!;
  assert.equal(p.label,"Unclear",id);assert.ok(p.quoteSpan,id);
}
assert.equal(normalizedCafe.find(p=>p.id==="revisions")!.type,"constraint");
assert.match(normalizedCafe.find(p=>p.id==="revisions")!.question!.text,/priced/);
assert.match(normalizedCafe.find(p=>p.id==="maintain")!.quote!,/haven't decided/);
assert.ok(normalizedCafe.some(p=>p.type==="content"&&p.label==="Confirmed"&&p.quote==="We'll provide the photos"));
assert.equal(rankQuestions(normalizedCafe,direct).length,6);
assert.equal(quoteVerdict({points:normalizedCafe,conflicts:direct}).status,"Blocked");
for (const [source,quote,text] of [
  ["We do not need a blog.","a blog","Blog"],
  ["Customer login is not required.","Customer login","Login"],
  ["No blog or customer login.","customer login","Login"],
  ["No login. Include a contact form.","Include a contact form.","Contact form"],
  ["We need a website without login.","a website","Website"],
  ["No login, but include checkout.","include checkout","Checkout"],
] as const){
  const point=verifyBrief(source,[makePoint({id:"polarity",type:"feature",quote,text,label:"Confirmed"})])[0];
  const shouldNegate = source.startsWith("We do not")||source.startsWith("Customer login is not")||source.startsWith("No blog or");
  assert.equal(point.label,shouldNegate?"Unclear":"Confirmed",source);assert.equal(point.negationRisk,shouldNegate,source);
}
const localCafe=verifyBrief(messyCafe,recoverMentionedResponsibilities(messyCafe,mockExtract(messyCafe)));
assert.equal(localCafe.filter(p=>p.quote?.includes("haven't decided")).length,1);
assert.ok(localCafe.some(p=>p.quote?.includes("haven't decided")&&p.label==="Unclear"&&p.type==="responsibility"));
assert.equal(localCafe.filter(p=>p.quote?.includes("separate pages")).length,1);
assert.ok(localCafe.some(p=>p.quote?.includes("Unlimited revisions")||p.quote?.includes("unlimited revisions")));
assert.equal(detectHeuristicConflicts(messyCafe,localCafe).length,1);
console.log("Live café regression: no false negation, one actual page conflict, grounded uncertainty, real negative exclusions, asset commitment and commercial blockers passed.");
