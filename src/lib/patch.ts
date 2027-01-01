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
import { findQuoteSpan, hasNegationRisk, normalizeWithOffsetMap } from "./engine";
import type {
  Brief,
  BriefPoint,
  ChangeLogEntry,
  PatchResult,
  QuoteSpan,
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

const ANSWER_CUES =
  /(?:\b(?:yes|yeah|yep|yup|correct|confirmed|right|absolutely|indeed|sounds good|perfect|great|fine|please|instead|actually|rather|will|we'll|i'll|send|share|by|before|after|deadline|budget|cost|price|asap|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|january|february|march|april|june|july|august|september|october|november|december|no|not|never)\b|[£$€]|\b\d{4}\b)/i;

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

/** Returns the sentence of `text` that contains `needle`, verbatim. */
function sentenceContaining(text: string, needle: string): string | null {
  const idx = text.toLowerCase().indexOf(needle.toLowerCase());
  if (idx === -1) return null;
  let start = 0;
  for (let i = idx; i >= 0; i -= 1) {
    const c = text[i];
    if (c === "." || c === "!" || c === "?" || c === "\n") {
      start = i + 1;
      break;
    }
  }
  let end = text.length;
  for (let i = idx; i < text.length; i += 1) {
    const c = text[i];
    if (c === "." || c === "!" || c === "?" || c === "\n") {
      end = i + 1;
      break;
    }
  }
  const sentence = text.slice(start, end).trim();
  return sentence.length >= 3 ? sentence : null;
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
): PatchResult {
  const brief: Brief = cloneBrief(currentBrief);
  const changelog: ChangeLogEntry[] = [];
  const replyNorm = normalizeWithOffsetMap(replyText).normalized;
  const hasCue = ANSWER_CUES.test(replyText);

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
    let match: { quote: string; span: QuoteSpan } | null = null;

    // (A) a confirmed statement lifted verbatim out of the reply
    for (const candidate of newExtractedPoints) {
      if (candidate.label !== "Confirmed" || !candidate.quote) continue;
      const span = findQuoteSpan(replyText, candidate.quote);
      if (!span) continue;
      const candidateKeywords = keywordsOf(`${candidate.text} ${candidate.quote}`);
      const overlap = overlapCount(candidateKeywords, ownKeywords);
      if (overlap >= 1 && (candidate.type === point.type || overlap >= 2)) {
        match = { quote: candidate.quote, span };
        adopted.add(candidate.id);
        break;
      }
    }

    // (B) direct keyword evidence sitting in the reply itself
    if (!match) {
      const hits = ownKeywords.filter((k) => replyNorm.includes(k));
      const strong = hits.length >= 2 || (hits.length >= 1 && hasCue);
      if (strong && hits.length >= 0 && hits.length > 0) {
        const sentence = sentenceContaining(replyText, hits[0]);
        if (sentence) {
          const span = findQuoteSpan(replyText, sentence);
          if (span) match = { quote: sentence, span };
        }
      }
    }

    if (!match) continue;

    const before: BriefPoint = { ...point };
    const grounded = replyText.slice(match.span.start, match.span.end);

    const next: BriefPoint = {
      ...point,
      label: "Confirmed",
      quote: grounded,
      quoteSpan: match.span,
      quoteSource: "reply",
      verification: "verified",
      negationRisk: hasNegationRisk(grounded),
      verificationNote: null,
      question: null,
    };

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
    if (candidate.label !== "Confirmed" || !candidate.quote || adopted.has(candidate.id)) {
      continue;
    }
    const span = findQuoteSpan(replyText, candidate.quote);
    if (!span) continue;
    const candidateKeywords = keywordsOf(`${candidate.text} ${candidate.quote}`);
    const duplicate = brief.points.some((p) => {
      const own = keywordsOf(`${p.text} ${p.quote ?? ""}`);
      const overlap = overlapCount(candidateKeywords, own);
      return overlap >= 2 || (overlap >= 1 && p.type === candidate.type);
    });
    if (duplicate) continue;

    const grounded = replyText.slice(span.start, span.end);
    const point = makePoint({
      id: uid("rp"),
      type: candidate.type,
      text: candidate.text,
      label: "Confirmed",
      quote: grounded,
      quoteSpan: span,
      quoteSource: "reply",
      verification: "verified",
      negationRisk: hasNegationRisk(grounded),
      question: null,
    });
    brief.points.push(point);
    changelog.push(entry(point, "added", `${shorten(point.text)} · new`, "—", `Confirmed from reply — “${grounded}”`));
    added += 1;
  }

  return { brief, changelog, upgraded, added, resolved };
}

function shorten(text: string, max = 38): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}
