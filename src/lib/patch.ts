/**
 * BriefReady — client reply diff loop.
 *
 * Takes the brief as it stands, the operator's original source text, the
 * client's reply and whatever the reply extractor produced, then maps answers
 * back onto the open points. Pure and deterministic: same inputs, same output.
 *
 * Rules:
 *  - points the operator edited by hand (userEdited) are never touched
 *  - an open point that the reply actually answers is upgraded to Confirmed,
 *    re-grounded against the REPLY text, and its question is resolved
 *  - genuinely new, verbatim statements in the reply are appended
 *  - every change is recorded as a Before → After changelog entry
 */
import { findQuoteSpan, hasNegationRisk, concreteStatement, detectHeuristicConflicts, mergeConflicts, currentConflicts } from "./engine";
import type {
  Brief,
  BriefPoint,
  ChangeLogEntry,
  PatchResult,
} from "./types";
import { cloneBrief, makePoint, uid } from "./types";

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "these", "those", "what", "which",
  "when", "where", "will", "would", "should", "could", "have", "has", "had",
  "been", "being", "were", "from", "into", "about", "then", "than", "also",
  "please", "send", "sent", "give", "need", "needs", "want", "wants", "make",
  "made", "take", "your", "ours", "their", "they", "them", "there", "here",
  "does", "doing", "done", "just", "only", "very", "much", "many", "like",
  "well", "back", "even", "still", "too", "same", "such", "per", "via", "etc",
  "shall", "draft", "write", "writes", "written", "supplied", "provide",
]);

/** Short but decisive terms that a 4 character floor would otherwise drop. */
const SHORT_KEYS = new Set([
  "pay", "app", "cms", "seo", "url", "ux", "ui", "kit", "ads", "faq", "copy",
  "text", "logo", "page", "site", "web", "shop", "cart", "user", "date", "days",
]);

/** Meaningful content words for a piece of text. */
export function keywordsOf(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9£$€'\s-]/g, " ")
    .split(/[\s-]+/)
    .map((w) => w.replace(/^['']+|['']+$/g, ""))
    .filter((w) => w.length > 0 && !STOP_WORDS.has(w))
    .filter((w) => w.length >= 4 || SHORT_KEYS.has(w));
  return Array.from(new Set(words));
}

function overlapCount(a: string[], b: string[]): number {
  return a.filter((k) => b.includes(k)).length;
}

function entry(
  point: BriefPoint,
  field: ChangeLogEntry["field"],
  title: string,
  before: string,
  after: string,
): ChangeLogEntry {
  return {
    id: uid("chg"),
    pointId: point.id,
    title,
    field,
    before,
    after,
  };
}

export function applyClientReply(
  currentBrief: Brief,
  originalText: string,
  replyText: string,
  newExtractedPoints: BriefPoint[],
  sourceId: string | null = null,
): PatchResult {
  const brief: Brief = cloneBrief(currentBrief);
  brief.conflicts=currentConflicts(brief.conflicts);
  const changelog: ChangeLogEntry[] = [];

  let upgraded = 0;
  let added = 0;
  let resolved = 0;

  // Re-ground existing confirmed quotes against the original source so spans
  // stay exact even if the operator re-tidied the text between runs.
  brief.points = brief.points.map((p) => {
    if (p.label !== "Confirmed" || p.quoteSource !== "client" || p.quoteSpan) return p;
    const span = findQuoteSpan(originalText, p.quote ?? "");
    return span ? { ...p, quoteSpan: span } : p;
  });

  const adopted = new Set<string>();

  const openPoints = brief.points.filter(
    (p) => p.label !== "Confirmed" && !p.userEdited,
  );

  for (const point of openPoints) {
    const ownKeywords = keywordsOf(`${point.text} ${point.question?.text ?? ""}`);
    const candidates = newExtractedPoints.filter(candidate => {
      if (candidate.id.startsWith("conflict:") || adopted.has(candidate.id) || candidate.type !== point.type || candidate.label !== "Confirmed" ||
          !candidate.quote || !concreteStatement(candidate.type, candidate.quote) || !findQuoteSpan(replyText, candidate.quote)) return false;
      const overlap = overlapCount(keywordsOf(candidate.quote), ownKeywords);
      return ["budget", "date"].includes(point.type) || overlap >= 1;
    });
    // Do not infer an answer from a keyword in raw text, and don't reuse one
    // answer across multiple questions. Ambiguous matches are reviewable.
    if (candidates.length !== 1) continue;
    const candidate = candidates[0];
    const otherMatches = openPoints.filter(p => p.id !== point.id && p.type === point.type &&
      (["budget", "date"].includes(p.type) || overlapCount(keywordsOf(candidate.quote!), keywordsOf(`${p.text} ${p.question?.text ?? ""}`)) >= 1));
    if (otherMatches.length) continue;
    const span = findQuoteSpan(replyText, candidate.quote!);
    if (!span) continue;
    adopted.add(candidate.id);
    const match = { span };

    const before: BriefPoint = { ...point };
    const grounded = replyText.slice(match.span.start, match.span.end);

    const next: BriefPoint = {
      ...point,
      text: grounded,
      sourceId,
      label: "Confirmed",
      quote: grounded,
      quoteSpan: match.span,
      quoteSource: "reply",
      verification: "verified",
      negationRisk: hasNegationRisk(grounded),
      verificationNote: null,
      question: null,
    };

    if (before.text !== grounded) changelog.push(entry(point, "text", `${shorten(point.text)} · answer`, before.text, grounded));
    if (before.label !== "Confirmed") {
      changelog.push(entry(point, "label", `${shorten(point.text)} · label`, before.label, "Confirmed"));
    }
    if ((before.quote ?? "") !== grounded) {
      changelog.push(
        entry(
          point,
          "quote",
          `${shorten(point.text)} · quote`,
          before.quote ? `“${before.quote}” (client text)` : "—",
          `“${grounded}” (reply)`,
        ),
      );
    }
    if (before.question) {
      changelog.push(
        entry(point, "question", `${shorten(point.text)} · question`, before.question.text, "Resolved — answered in client reply"),
      );
      resolved += 1;
    }

    brief.points = brief.points.map((p) => (p.id === point.id ? next : p));
    upgraded += 1;
  }

  // Brand new, verbatim statements from the reply that no open point covered.
  for (const candidate of newExtractedPoints) {
    if (candidate.id.startsWith("conflict:") || candidate.label !== "Confirmed" || !candidate.quote || adopted.has(candidate.id)) {
      continue;
    }
    const span = findQuoteSpan(replyText, candidate.quote);
    if (!span) continue;
    const grounded = replyText.slice(span.start, span.end);
    if (!concreteStatement(candidate.type, grounded)) continue;
    if (brief.points.some(p => p.type === candidate.type && p.quote?.trim().toLowerCase() === grounded.trim().toLowerCase())) continue;
    const previous = brief.points.find(p => p.type === candidate.type && p.label === "Confirmed" &&
      (["budget", "date"].includes(p.type) || overlapCount(keywordsOf(p.quote ?? p.text), keywordsOf(grounded)) >= 1));
    const point = makePoint({
      id: uid("rp"), type: candidate.type, text: grounded,
      label: previous ? "Unclear" : "Confirmed",
      quote: grounded, quoteSpan: span, sourceId, quoteSource: "reply",
      verification: "verified", negationRisk: hasNegationRisk(grounded),
      question: previous ? { text: `Does this replace the earlier requirement "${previous.text}", or add to it?`, priority: 1, reason: "Potential scope revision." } : null,
    });
    brief.points.push(point);
    changelog.push(entry(point, "added", `${shorten(point.text)} · new`, "—", previous ? "Potential revision — review required" : `Confirmed from reply — “${grounded}”`));
    added += 1;
  }

  // The model must address the specific conflict ID with a verbatim, decisive
  // statement. Verify the quoted source and require topic overlap before
  // recording; generic affirmations and unsupported model claims stay open.
  for (const conflict of brief.conflicts.filter(c=>!c.resolved)) {
    const topic=keywordsOf(conflict.sideA.quote+" "+conflict.sideB.quote+" "+conflict.resolutionQuestion);
    const explicit=(quote:string)=>!quote.includes("?") &&
      /\b(?:priorit(?:y|ize|ise)|prefer|instead|allow(?:ed)?|fine|agree(?:d)?|must|will|shall|can be|may be|do not need|does not need|no need|fixed|keep)\b/i.test(quote) &&
      overlapCount(keywordsOf(quote),topic)>=1;
    const candidate=newExtractedPoints.find(p=>p.id==="conflict:"+conflict.id&&p.label==="Confirmed"&&p.quote&&explicit(p.quote));
    if(!candidate?.quote)continue;
    const span=findQuoteSpan(replyText,candidate.quote);
    if(!span)continue;
    const quote=replyText.slice(span.start,span.end);
    conflict.resolved=true;
    conflict.resolution={quote,span,sourceId};
    const decision=makePoint({id:uid("decision"),type:"constraint",text:quote,label:"Confirmed",quote,quoteSpan:span,sourceId,quoteSource:"reply",verification:"verified"});
    if(!brief.points.some(p=>p.quote===quote&&p.quoteSource==="reply")){brief.points.push(decision);added++;}
    changelog.push({id:uid("chg"),pointId:decision.id,title:"Scope decision · "+shorten(conflict.summary),field:"conflict",before:"open",after:quote});
    resolved++;
  }

  // Preserve resolved decisions and surface new tensions from changed scope.
  const detected = detectHeuristicConflicts(originalText, brief.points.filter(p=>p.quoteSource==="client"));
  brief.conflicts = mergeConflicts(brief.conflicts, detected);
  return { brief, changelog, upgraded, added, resolved };
}

function shorten(text: string, max = 38): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}
