/**
 * BriefReady — pure deterministic verification engine.
 *
 * Zero UI, zero network, zero side effects. Every function here is a total
 * function over plain data, which makes the whole verification story unit
 * testable in isolation:
 *
 *   normalizeWithOffsetMap → index-preserving normalisation
 *   findQuoteSpan          → verbatim grounding of a claim in the source
 *   verifyBrief            → force-downgrade anything that cannot be grounded
 *   detectHeuristicConflicts → rule based clash detection
 *   rankQuestions          → editorial priority ranking
 */
import type {
  BriefPoint,
  ConflictItem,
  ConflictSide,
  GapLabel,
  RankedQuestion,
  QuoteSpan,
} from "./types";
import { makeConflict, makePoint } from "./types";

/* ------------------------------------------------------------------ *
 * 1. Normalisation with an offset map
 * ------------------------------------------------------------------ */

export interface NormalizedText {
  /** Lower-cased, de-quoted, whitespace-collapsed copy. */
  normalized: string;
  /** offsets[i] = index in the RAW string of the character that produced normalized[i]. */
  offsets: number[];
}

/** Curly / typographic characters folded onto their ASCII equivalents. */
const CHAR_MAP: Record<string, string> = {
  "\u2018": "'", // ‘
  "\u2019": "'", // ’
  "\u201A": "'", // ‚
  "\u201B": "'", // ‛
  "\u2032": "'", // ′
  "\u201C": '"', // “
  "\u201D": '"', // ”
  "\u201E": '"', // „
  "\u2033": '"', // ″
  "\u00AB": '"', // «
  "\u00BB": '"', // »
  "\u2039": "'", // ‹
  "\u203A": "'", // ›
  "\u2013": "-", // –
  "\u2014": "-", // —
  "\u2212": "-", // −
  "\u00AD": "", // soft hyphen
  "\u2026": "...", // …
  "\u00A0": " ", // nbsp
  "\u2000": " ",
  "\u2001": " ",
  "\u2002": " ",
  "\u2003": " ",
  "\u2004": " ",
  "\u2005": " ",
  "\u2006": " ",
  "\u2007": " ",
  "\u2008": " ",
  "\u2009": " ",
  "\u200A": " ",
  "\u200B": "", // zero width space
  "\u200C": "",
  "\u200D": "",
  "\u2060": "",
  "\uFEFF": "",
};

const isWhitespace = (ch: string): boolean => ch === " " || ch === "\n" || ch === "\t" || ch === "\r" || /\s/.test(ch);

/**
 * Lower-cases, folds curly quotes/dashes, collapses every run of whitespace
 * into a single space and records — for every surviving character — the exact
 * index in the raw string it came from.
 */
export function normalizeWithOffsetMap(rawText: string): NormalizedText {
  const out: string[] = [];
  const offsets: number[] = [];

  let pendingSpace = false;
  let spaceIdx = 0;

  const emit = (chars: string, rawIdx: number): void => {
    for (const c of chars) {
      out.push(c);
      offsets.push(rawIdx);
    }
  };

  let i = 0;
  // Never emit a leading space (keeps offsets honest for trimmed quotes).
  while (i < rawText.length && isWhitespace(rawText[i])) i += 1;

  for (; i < rawText.length; i += 1) {
    const ch = rawText[i];
    if (isWhitespace(ch)) {
      if (out.length > 0 && !pendingSpace) {
        pendingSpace = true;
        spaceIdx = i;
      }
      continue;
    }
    if (pendingSpace) {
      out.push(" ");
      offsets.push(spaceIdx);
      pendingSpace = false;
    }
    if (ch.charCodeAt(0) < 32) continue;
    const mapped = CHAR_MAP[ch] ?? ch;
    const lower = mapped.toLowerCase();
    if (lower.length === 0) continue;
    emit(lower, i);
  }

  return { normalized: out.join(""), offsets };
}

/* ------------------------------------------------------------------ *
 * 2. Verbatim quote grounding
 * ------------------------------------------------------------------ */

/**
 * Finds `quote` inside `rawText`, tolerating only the normalisation above
 * (case, curly quotes, whitespace runs). Returns exact raw offsets, or null
 * when the string simply is not there — no fuzzy matching, ever.
 */
export function findQuoteSpan(rawText: string, quote: string): QuoteSpan | null {
  if (!rawText || !quote || !quote.trim()) return null;
  const n = normalizeWithOffsetMap(rawText);
  const q = normalizeWithOffsetMap(quote);
  if (!q.normalized || !n.normalized) return null;

  const idx = n.normalized.indexOf(q.normalized);
  if (idx === -1) return null;

  const first = n.offsets[idx];
  const last = n.offsets[idx + q.normalized.length - 1];
  if (first === undefined || last === undefined) return null;
  const start = first;
  const end = last + 1;
  if (end <= start) return null;
  return { start, end };
}

/* ------------------------------------------------------------------ *
 * 3. Negation detection
 * ------------------------------------------------------------------ */

const NEGATION_TOKENS = [
  "no",
  "not",
  "never",
  "without",
  "avoid",
  "skip",
  "dont",
  "don't",
  "cannot",
  "can't",
  "except",
  "exclude",
  "unless",
  "instead of",
  "rather than",
  "stop",
  "prevent",
  "no longer",
  "isn't", "aren't", "won't", "shouldn't", "mustn't", "doesn't",
];

function wordBoundaryPattern(token: string): RegExp {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i");
}

/** True when the text contains negating language that flips the requirement. */
export function hasNegationRisk(text: string): boolean {
  if (!text) return false;
  const normalized = normalizeWithOffsetMap(text).normalized
    // Comparators and expressions of uncertainty are not polarity reversals.
    .replace(/\b(?:no|not)\s+(?:more|less|fewer|later|earlier|greater|lower)\s+than\b/g," ")
    .replace(/\bnot\s+(?:only|sure|certain|decided|yet decided|set|yet set|confirmed|yet confirmed)\b/g," ");
  return NEGATION_TOKENS.some((token) => wordBoundaryPattern(token).test(normalized));
}

/* ------------------------------------------------------------------ *
 * 4. Brief verification
 * ------------------------------------------------------------------ */

/**
 * Guarantees "zero unverified confirmations":
 *  - Confirmed/Unclear with a quote that is NOT in the source → forced to
 *    Unclear + verification "downgraded" + the downgrade note.
 *  - Confirmed with no quote at all → forced to Unclear (nothing to prove it).
 *  - Confirmed/Unclear with a found quote → "verified" + exact quoteSpan.
 *  - Missing points are never verified (they are gaps by definition).
 */
/** Check category-specific completeness, not just whether a keyword exists. */
export function concreteStatement(type: BriefPoint["type"], text: string): boolean {
  if (commercialRisk(type, text)) return false;
  if (/\?|\b(?:maybe|perhaps|might|may need|may have to|not sure|tbd|to be decided|not decided|not set|unsure|we.ll decide|will confirm|haven.t|hasn.t|not yet)\b/i.test(text)) return false;
  if (type === "budget") return /(?:[₹£$€]\s*\d|\b(?:INR|USD|GBP|EUR|Rs\.?)\s*\d|\b\d[\d,.]*\s*(?:k|lakh|crore|rupees|dollars|pounds|euros)\b)/i.test(text) && !/\b(?:no budget|budget unknown|budget not)\b/i.test(text);
  if (type === "date") return /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|\d+\s*(?:day|week|month)s?)\b|\b\d{1,4}[-/]\d{1,2}(?:[-/]\d{1,4})?\b/i.test(text);
  return text.trim().length >= 5;
}

/** Stop at a sentence ending even if the verbatim quote already includes it.
 * The old right-hand search accidentally consumed the entire next sentence. */
function adjacentContext(raw:string,span:QuoteSpan) {
  const prefix=raw.slice(0,span.start);
  const suffix=raw.slice(span.end);
  const quote=raw.slice(span.start,span.end);
  const left=prefix.search(/[^.!?;\n]*$/);
  const right=suffix.search(/[.!?;\n]/);
  const before=prefix.slice(left<0?0:left);
  const after=/[.!?;]\s*$/.test(quote)?"":suffix.slice(0,right<0?suffix.length:right+1);
  return {before,quote,after,context:(before+quote+after).trim()};
}
function localNegationRisk(before:string,quote:string,after:string):boolean {
  if(hasNegationRisk(quote))return true;
  // Negation before a quote can govern it; reset after a distinct clause.
  // Keep coordinated exclusions ("no blog or login") within their scope.
  const nearest=before.split(/,|\b(?:but|however|whereas|while|and\s+(?:we|you|they|customers|users|allow|add|include|use|support|provide|need|want|build|create))\b/i).at(-1)??"";
  if(hasNegationRisk(nearest.slice(-120)))return true;
  // A following negative predicate can exclude the quoted subject, but
  // "website without login" does not negate the existence of the website.
  return /^\s*(?:(?:is|are|was|were|will be|should be|must be|shall be)\s+(?:not\b|excluded\b|unnecessary\b)|(?:isn't|aren't|won't|shouldn't|mustn't)\b|(?:is|are)\s+not\s+needed\b)/i.test(after);
}

const MAINTENANCE = /\b(?:maintain(?:s|ed|ing|ance)?|maintenance|post[- ]launch (?:support|updates?|ownership)|ongoing (?:support|updates?))\b/i;
const UNDECIDED = /\b(?:might|maybe|perhaps|not sure|not decided|not yet decided|haven['’]?t decided|hasn['’]?t decided|to be decided|tbd|unsure|undecided|who (?:will|should|would|is going to))\b/i;
/** The extractor sometimes describes explicitly mentioned uncertainty as
 * Missing, which discards its source. Recover the actual maintenance clause.
 * This only runs for original requests, not for reply matching. */
export function recoverMentionedResponsibilities(rawText:string,points:BriefPoint[]):BriefPoint[]{
  const clauses=rawText.split(/(?<=[.!?;])\s+|\n+/).map(s=>s.trim());
  let out=[...points];
  const maintenance=clauses.find(s=>MAINTENANCE.test(s)&&UNDECIDED.test(s));
  if(maintenance){
    const question={text:"Who will handle ongoing maintenance and updates after launch, and is support part of the quoted scope?",priority:1,reason:"The client explicitly left post-launch ownership undecided."};
    const match=out.find(p=>p.type==="responsibility"&&MAINTENANCE.test(p.text+" "+(p.quote??"")+" "+(p.question?.text??"")));
    const replacement=makePoint({id:match?.id??"grounded_maintenance",type:"responsibility",text:"Post-launch maintenance ownership",quote:maintenance,label:"Unclear",question});
    out=match?out.map(p=>p.id===match.id?replacement:p):[...out,replacement];
  }
  // Preserve a stated client asset commitment even when a separate content
  // writing decision is uncertain in the very same sentence.
  const asset=rawText.match(/\b(?:we(?:['’]ll| will)|(?:the )?client (?:will|shall))\s+(?:provide|supply|send)\s+(?:the\s+)?(?:photos?|images?|assets|logo)\b/i);
  if(asset && asset.index!==undefined){
    const span={start:asset.index,end:asset.index+asset[0].length};
    const {before,after}=adjacentContext(rawText,span);
    if(!localNegationRisk(before,asset[0],after)&&!UNDECIDED.test(before)&&
      !out.some(p=>p.label==="Confirmed"&&p.quote&&p.quote.toLowerCase().includes(asset[0].toLowerCase()))){
      out.push(makePoint({id:"grounded_client_assets",type:"content",text:asset[0],quote:asset[0],label:"Confirmed"}));
    }
  }
  return out;
}

export function verifyBrief(rawText: string, points: BriefPoint[]): BriefPoint[] {
  return points.map((point) => {
    if (point.label === "Missing") return { ...point, quote: null, verification: "not_required", quoteSpan: null, negationRisk: false };
    const span = point.quote ? findQuoteSpan(rawText, point.quote) : null;
    const downgrade = (reason: string, quoteSpan: QuoteSpan | null = null): BriefPoint => ({
      ...point, label: "Unclear", verification: "downgraded", quoteSpan,
      verificationNote: reason, negationRisk: point.quote ? hasNegationRisk(point.quote) : false,
      question: point.question ?? { text: `Can you clarify or confirm: "${point.text}"?`, priority: 2, reason },
    });
    if (!span) return downgrade(point.quote ? "Downgraded: Quote not found in client text" : "Downgraded: No verbatim quote provided");
    const {before,quote,after,context} = adjacentContext(rawText,span);
    const negationRisk = localNegationRisk(before,quote,after);
    if ((negationRisk && !hasNegationRisk(quote)) || (negationRisk && !hasNegationRisk(point.text))) {
      return { ...downgrade("Negation in the source changes the meaning; review the full source sentence.", span), quote, negationRisk };
    }
    const risk = commercialRisk(point.type, quote) ?? (point.type==="budget"||point.type==="date"?commercialRisk(point.type,context):null);
    if (risk && (point.label === "Confirmed" || point.label === "Unclear")) {
      return { ...point, type: /\brevisions?\b/i.test(quote) && point.type==="feature" ? "constraint" : point.type, text: quote, label: "Unclear", quote, quoteSpan: span,
        verification: "verified", negationRisk, verificationNote: risk.reason,
        question: {text:risk.question,priority:1,reason:risk.reason} };
    }
    if (point.label === "Confirmed" && !concreteStatement(point.type, quote)) {
      return { ...downgrade("The source exists, but does not specify a concrete answer.", span), quote, negationRisk };
    }
    // Automatic confirmation is the actual source wording, never the model's
    // unsupported paraphrase. A human may subsequently edit/review it.
    return { ...point, text: point.label === "Confirmed" ? quote : point.text,
      quote, verification: "verified", quoteSpan: span, negationRisk,
      verificationNote: null,
      question: point.label === "Confirmed" ? null : point.question ?? { text: `Can you clarify "${quote}"?`, priority: 2, reason: "Source is unclear." },
    };
  });
}

/* ------------------------------------------------------------------ *
 * 5. Heuristic conflict detection
 * ------------------------------------------------------------------ */

// A visual style is compatible with complex functionality. Require an
// explicit page-count restriction before suggesting an architecture trade-off.
const SIMPLICITY: RegExp[] = [
  /\b(?:just|only|exactly|maximum of|at most|no more than|not more than) (?:one|1|a single) (?:web )?page\b/,
  /\bsingle[-\s]?page (?:site|website|only)\b/,
  /\bone[-\s]page (?:site|website|only)\b/,
  /\b(?:no|without) (?:additional|separate|other|multiple) pages\b/,
];

export function commercialRisk(type: BriefPoint["type"], text: string): { question: string; reason: string } | null {
  const t=text.toLowerCase();
  if (type === "budget" && /\b(?:around|about|roughly|approximately|approx\.?|estimated|tentative|ballpark|ish|maybe|flexible)\b/i.test(t)) {
    return {question:"What is the approved budget or maximum spend, and what costs are included or excluded?",reason:"Indicative budget is not an agreed price or spending limit."};
  }
  if ((type === "constraint" || type === "feature") && /\b(?:unlimited|unrestricted|as many as (?:needed|necessary)|until (?:we(?:'re| are)|the client is|you(?:'re| are)) (?:happy|satisfied))\b/i.test(t) && /\b(?:revision|revisions|changes|iterations|happy|satisfied)\b/i.test(t) && !/\b(?:no|not|without)\s+unlimited\b/i.test(t)) {
    return {question:"How many revision rounds are included, and how will additional changes be priced and approved?",reason:"Unbounded revisions leave effort and price open-ended."};
  }
  if (type === "date" && /\b(?:flexible|ideally|hopefully|tentative|target|would love|aim(?:ing)?|if possible|asap)\b/i.test(t) && !/\b(?:not flexible|non[- ]negotiable)\b/i.test(t)) {
    return {question:"What is the committed launch date and latest acceptable delivery date?",reason:"A preferred date is not a committed deadline."};
  }
  return null;
}

// Keep a quote attached while requiring a commercial decision.
const COMMERCE: RegExp[] = [
  /\border(s|ing|ed)?\b/,
  /\bpaid?\b/,
  /\bpayment\b/,
  /\bcheckout\b/,
  /\bcart\b/,
  /\bbasket\b/,
  /\bpurchase\b/,
  /\bbuy\b/,
  /\bbooking\b/,
  /\bbook now\b/,
];

const ACCOUNT: RegExp[] = [
  /\blog[-\s]?in\b/,
  /\bsign[-\s]?in\b/,
  /\baccount\b/,
  /\bregister\b/,
  /\bmember(ship|s)?\b/,
  /\bprofile\b/,
];

const URGENCY: RegExp[] = [
  /\basap\b/,
  /\burgent\b/,
  /\bimmediately\b/,
  /\bstraight away\b/,
  /\bthis week\b/,
  /\bnext week\b/,
  /\bby (mon|tues|wednes|thurs|fri|satur|sun)day\b/,
  /\bby the end of\b/,
  /\bdeadline\b/,
  /\brush(ed)?\b/,
];

const CONTENT_PENDING: RegExp[] = [
  /\bwe'?ll send\b/,
  /\bwe will send\b/,
  /\byou'?ll (send|provide|get)\b/,
  /\bto follow\b/,
  /\bstill to come\b/,
  /\bsend (you )?(the )?(photos|images|copy|content|logo|assets)\b/,
  /\bphotos? (are|is) coming\b/,
  /\bpending\b/,
];

function pointHaystack(point: BriefPoint): string {
  return `${point.text} ${point.quote ?? ""}`.toLowerCase();
}

function firstMatch(points: BriefPoint[], patterns: RegExp[]): BriefPoint | undefined {
  return points.find((p) => p.quote && p.quoteSpan && !p.negationRisk && patterns.some((re) => re.test(pointHaystack(p))));
}

function sideFor(point: BriefPoint, rawText: string): ConflictSide {
  const quote = point.quote?.trim() || point.text;
  const span =
    point.quoteSpan ?? (point.quote ? findQuoteSpan(rawText, point.quote) : null);
  return { quote, span };
}

/**
 * Scans for clashing concepts (simplicity vs. transactional depth,
 * simplicity vs. accounts, urgency vs. client-supplied assets) and pairs the
 * two verbatim quotes into a ConflictItem with a resolution question.
 */
export function detectHeuristicConflicts(
  rawText: string,
  points: BriefPoint[],
): ConflictItem[] {
  const out: ConflictItem[] = [];
  const seenPairs = new Set<string>();
  const seenIds = new Set<string>();

  const push = (
    rule: string,
    a: BriefPoint | undefined,
    b: BriefPoint | undefined,
    summary: string,
    question: string,
  ): void => {
    if (!a || !b || a.id === b.id) return;
    const pairKey = [a.id, b.id].sort().join("|") + rule;
    if (seenPairs.has(pairKey)) return;
    seenPairs.add(pairKey);
    const id = `hc_${rule}_${a.id}_${b.id}`;
    if (seenIds.has(id)) return;
    seenIds.add(id);
    out.push(
      makeConflict({
        id,
        summary,
        sideA: sideFor(a, rawText),
        sideB: sideFor(b, rawText),
        resolutionQuestion: question,
      }),
    );
  };

  const simple = points.find(p=>p.quote&&p.quoteSpan&&p.verification==="verified"&&SIMPLICITY.some(re=>re.test(p.quote!.toLowerCase())));
  const separatePages = points.find(p=>p.id!==simple?.id&&p.quote&&p.quoteSpan&&p.verification==="verified"&&!p.negationRisk&&
    /\b(?:separate|additional|multiple|individual|dedicated) (?:[a-z]+ )?pages\b|\bpages? for each\b/i.test(p.quote));
  const commerce = firstMatch(points, COMMERCE);
  const account = firstMatch(points, ACCOUNT);
  const urgency = firstMatch(points, URGENCY);
  const pending = firstMatch(points, CONTENT_PENDING);

  if(simple&&separatePages){
    push("scope_page_count",simple,separatePages,"Explicit page-count conflict",
      "Which requirement takes priority: the one-page limit, or separate category/dashboard pages? Should the additional content use sections inside one page instead?");
  }
  if (simple && commerce && !separatePages) {
    push(
      "scope_commerce",
      simple,
      commerce,
      "Architecture trade-off: explicit page limit vs. checkout",
      `They asked for "${simple.quote ?? simple.text}" and also for "${
        commerce.quote ?? commerce.text
      }". Can checkout and confirmations be embedded in the single page, or are additional screens allowed?`,
    );
  }

  if (simple && account && !separatePages) {
    push(
      "scope_account",
      simple,
      account,
      "Architecture trade-off: explicit page limit vs. accounts",
      `"${simple.quote ?? simple.text}" sits alongside "${
        account.quote ?? account.text
      }". Should accounts use embedded panels, or may they have separate screens?`,
    );
  }

  if (urgency && pending) {
    push(
      "timeline_content",
      urgency,
      pending,
      "Schedule dependency: urgent launch and pending assets",
      `The work is needed ${urgency.quote ?? urgency.text} while "${
        pending.quote ?? pending.text
      }" is still outstanding. Do we launch on time with placeholder material, or hold for the real assets and move the date?`,
    );
  }

  return out;
}

/** Both sides of a literal contradiction are stated requirements. Keep the
 * conflict open without counting the same decision again as a point gap.
 * Never auto-confirm a conditional or ungrounded statement. */
export function clarifyExplicitPageConflict(rawText:string,points:BriefPoint[],conflicts:ConflictItem[]):BriefPoint[]{
  const conflict=conflicts.find(c=>c.id.startsWith("hc_scope_page_count_")&&!c.resolved);
  if(!conflict)return points;
  return points.map(p=>{
    if(p.label!=="Unclear"||p.verification!=="verified"||!p.quote||!p.quoteSpan||
      (p.quote!==conflict.sideA.quote&&p.quote!==conflict.sideB.quote)||
      !/\b(?:conflicts?|contradict\w*|clash\w*|priority)\b/i.test(p.question?.reason??""))return p;
    const context=adjacentContext(rawText,p.quoteSpan).context;
    if(UNDECIDED.test(context)||/\b(?:unless|if possible|ideally|prefer|would like|could)\b/i.test(context))return p;
    return {...p,label:"Confirmed",text:p.quote,question:null,verificationNote:null};
  });
}

/** Old heuristics treated visual minimalism as a page-count constraint.
 * Leave historical resolved decisions intact; drop only unsupported open
 * engine-generated suggestions on migration/reply. */
export function currentConflicts(conflicts: ConflictItem[]): ConflictItem[] {
  return conflicts.filter(c => c.resolved || !/^hc_scope_(?:commerce|account)_/.test(c.id) ||
    SIMPLICITY.some(re => re.test(c.sideA.quote.toLowerCase())));
}

/** Merge heuristic conflicts with any supplied ones, de-duplicating by id. */
export function mergeConflicts(
  existing: ConflictItem[],
  detected: ConflictItem[],
): ConflictItem[] {
  const byId = new Map<string, ConflictItem>();
  for (const c of currentConflicts(existing)) byId.set(c.id, c);
  for (const c of detected) if (!byId.has(c.id)) byId.set(c.id, c);
  return Array.from(byId.values());
}

/* ------------------------------------------------------------------ *
 * 6. Question ranking
 * ------------------------------------------------------------------ */

const STYLING_OR_URGENT =
  /(style|styling|design|colou?r|typograph|font|look|feel|brand|asap|urgent|when|deadline|timeline|date|deliver by)/;

/**
 * Priority 1 — conflicts (two requirements pull against each other)
 * Priority 2 — missing core deliverables, dates and budgets
 * Priority 3 — unclear styling / ASAP items
 * Priority 4 — everything else still open
 */
export function rankQuestions(
  points: BriefPoint[],
  conflicts: ConflictItem[],
): RankedQuestion[] {
  const out: RankedQuestion[] = [];

  conflicts
    .filter((c) => !c.resolved)
    .forEach((c, index) => {
      out.push({
        key: `conflict:${c.id}`,
        priority: 1,
        text: c.resolutionQuestion,
        reason: `Conflict ${index + 1} — ${c.summary}.`,
        kind: "conflict",
        refId: c.id,
      });
    });

  points.forEach((point) => {
    if (point.label === "Confirmed") return;
    const question = point.question ?? { text: `Can you clarify "${point.text}"?`, reason: "Unresolved requirement", priority: 2 };
    const haystack = `${point.text} ${point.quote ?? ""} ${question.text}`.toLowerCase();
    let priority = 4;
    if (point.label === "Missing") {
      priority =
        point.type === "deliverable" || point.type === "date" || point.type === "budget"
          ? 2
          : 4;
    } else if (point.label === "Unclear") {
      priority = ["deliverable", "date", "budget", "responsibility"].includes(point.type) ? 2 : STYLING_OR_URGENT.test(haystack) ? 3 : 4;
    }
    if (commercialRisk(point.type, point.quote ?? point.text)) priority = 1;
    out.push({
      key: `point:${point.id}`,
      priority,
      text: question.text,
      reason: question.reason || `${point.label} · ${point.type}`,
      kind: "point",
      refId: point.id,
    });
  });

  return out.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    if (a.kind !== b.kind) return a.kind === "conflict" ? -1 : 1;
    return 0;
  });
}
