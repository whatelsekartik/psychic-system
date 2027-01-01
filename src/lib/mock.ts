/**
 * BriefReady — deterministic mock extractor.
 *
 * Used when no model key is configured (or when a model
 * call fails) so the product works instantly out of the box. Two branches:
 *
 *   1. the exact Bakery sample request — a fully worked, realistic extraction
 *   2. a generic sentence-classifying heuristic for any other input
 *
 * Quotes are always verbatim slices of the input, so the verification pass
 * downstream confirms them rather than downgrading them.
 */
import type { BriefPoint } from "./types";
import { makePoint } from "./types";

export const SAMPLE_BAKERY_TEXT =
  "Hi, we need a modern website for our bakery ASAP. Keep it simple, just one page, but customers should be able to order and pay online. We'll send the photos.";

/**
 * Only claim the sample when its verbatim quotes are actually present —
 * otherwise the verification pass would downgrade every point of a merely
 * bakery-flavoured request.
 */
export function looksLikeSample(text: string): boolean {
  return text.trim() === SAMPLE_BAKERY_TEXT;
}

/* ------------------------------------------------------------------ *
 * The Bakery sample
 * ------------------------------------------------------------------ */

function bakeryPoints(): BriefPoint[] {
  return [
    makePoint({
      id: "bak_1",
      type: "deliverable",
      text: "Modern website for the bakery",
      label: "Confirmed",
      quote: "a modern website for our bakery",
    }),
    makePoint({
      id: "bak_2",
      type: "constraint",
      text: "Keep the design simple",
      label: "Confirmed",
      quote: "Keep it simple",
    }),
    makePoint({
      id: "bak_3",
      type: "deliverable",
      text: "Single-page site — everything on one page",
      label: "Confirmed",
      quote: "just one page",
    }),
    makePoint({
      id: "bak_4",
      type: "feature",
      text: "Customers can place orders online",
      label: "Confirmed",
      quote: "customers should be able to order and pay online",
    }),
    makePoint({
      id: "bak_5",
      type: "feature",
      text: "Online payment at checkout",
      label: "Confirmed",
      quote: "order and pay online",
    }),
    makePoint({
      id: "bak_6",
      type: "date",
      text: "Delivery needed ASAP",
      label: "Confirmed",
      quote: "ASAP",
    }),
    makePoint({
      id: "bak_7",
      type: "content",
      text: "Photography supplied by the client",
      label: "Unclear",
      quote: "We'll send the photos",
      question: {
        text: "Which photos, and by when? We need the originals (roughly 2000px wide) before the gallery can be built — will they arrive before the ASAP deadline?",
        priority: 3,
        reason: "Client-supplied assets sit on the critical path for an ASAP launch.",
      },
    }),
    makePoint({
      id: "bak_8",
      type: "budget",
      text: "Budget not stated",
      label: "Missing",
      question: {
        text: "What budget range should we design within? It decides whether this is a template build or a custom design.",
        priority: 2,
        reason: "No figure anywhere in the brief — scope and pricing cannot be set.",
      },
    }),
    makePoint({
      id: "bak_9",
      type: "content",
      text: "Page copy and wording not supplied",
      label: "Missing",
      question: {
        text: "Who writes the page copy — shall we draft the headlines and product text, or will you send it?",
        priority: 4,
        reason: "Copy length drives how much fits on a single page.",
      },
    }),
  ];
}

/* ------------------------------------------------------------------ *
 * Generic heuristic extraction (any input, still fully verbatim)
 * ------------------------------------------------------------------ */

const RULES: { type: BriefPoint["type"]; pattern: RegExp; text: (s: string) => string }[] = [
  {
    type: "deliverable",
    pattern: /\b(?:website|web app|mobile app|landing page|dashboard|application|logo design|shop|platform)\b/,
    text: () => "Deliverable mentioned",
  },
  {
    type: "budget",
    pattern: /(budget|cost|price|pricing|₹|INR|Rs\.|£\s?\d|\$\s?\d|€\s?\d|\b\d{2,}[kK]\b|quote for)/,
    text: () => "Budget / pricing stated",
  },
  {
    type: "date",
    pattern: /(asap|by (mon|tues|wednes|thurs|fri|satur|sun)day|this week|next week|deadline|launch|delivery date|by (?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|urgent|immediately|by the end of|within \d+ (days|weeks|months))/,
    text: () => "Timeline / deadline stated",
  },
  {
    type: "feature",
    pattern: /(order|pay(ment|ing)?|checkout|cart|basket|purchase|booking|reserv(?:e|ation)|buy now)/,
    text: () => "Commerce — ordering / payment flow",
  },
  {
    type: "feature",
    pattern: /(log[- ]?in|sign[- ]?in|account|register|member|profile)/,
    text: () => "Accounts / authentication",
  },
  {
    type: "feature",
    pattern: /(contact form|newsletter|blog|gallery|shop|search|reviews|testimonials|map|opening hours|booking|chat|enquiry|menu|catalog)/,
    text: () => "Additional feature requested",
  },
  {
    type: "content",
    pattern: /(photos?|images?|pictures|video|logo|copy|content|text|wording|assets)/,
    text: () => "Content / assets involved",
  },
  {
    type: "responsibility",
    pattern: /\b(?:final approval|sign[- ]off|feedback|project owner|responsible for|maintenance|maintain(?:s|ed|ing)?|post[- ]launch support)\b/,
    text: () => "Approval or ownership described",
  },
  {
    type: "constraint",
    pattern: /(simple|one page|minimal|responsive|mobile[- ]?first|must|only|without|no |don't|do not|avoid|limit|revision|iterations?)/,
    text: () => "Constraint on the build",
  },
];

export function heuristicExtract(rawText: string): BriefPoint[] {
  const sentences = rawText
    .split(/(?<=[.!?])\s+|\n+|;\s+/)
    .map((s) => s.trim())
    .flatMap(s=>/\b(?:photos?|images?|assets|copy|content)\b/i.test(s)&&/,\s+but\s+/i.test(s)?s.split(/,\s+but\s+/i):[s])
    .filter((s) => s.length > 2);

  const points: BriefPoint[] = [];
  const budgetSeen = /(budget|cost|price|pricing|₹|INR|Rs\.|£\s?\d|\$\s?\d|€\s?\d|\b\d{2,}[kK]\b)/i.test(rawText);
  const contentSeen = /(photos?|images?|logo|copy|content|wording|assets)/i.test(rawText);

  let index = 0;
  for (const sentence of sentences) {
    for (const rule of RULES) {
      if (!rule.pattern.test(sentence.toLowerCase())) continue;
      // "Who will maintain the website after launch" is an ownership
      // question, not an additional deliverable or delivery deadline.
      if(/\b(?:maintain(?:s|ed|ing)?|maintenance|post[- ]launch support)\b/i.test(sentence)&&
        /\b(?:who|decided|uncertain|unsure|tbd)\b/i.test(sentence)&&rule.type!=="responsibility")continue;
      // A second generic feature card with the exact same dashboard/pages
      // sentence adds no information to the deliverable already recorded.
      if(rule.type==="feature"&&points.some(p=>p.type==="deliverable"&&p.quote===sentence)&&
        /\b(?:separate|additional|individual|dedicated) pages\b/i.test(sentence))continue;
      const duplicate = points.some(
        (p) => p.type === rule.type && (p.quote ?? "").toLowerCase() === sentence.toLowerCase(),
      );
      if (duplicate) continue;
      index += 1;
      const uncertain = /\b(maybe|perhaps|not sure|tbd|to be decided|unclear|later|whenever|somehow|might|not decided|undecided|haven.t decided)\b/i.test(
        sentence,
      );
      points.push(
        makePoint({
          id: `hx_${index}`,
          type: rule.type,
          text: sentence,
          label: uncertain ? "Unclear" : "Confirmed",
          quote: sentence,
          question: uncertain
            ? {
                text: `Can you confirm this line from your message: “${trim(sentence, 120)}”?`,
                priority: 3,
                reason: "Flagged as tentative by the extractor.",
              }
            : null,
        }),
      );
      if (points.length >= 24) break;
    }
    if (points.length >= 24) break;
  }

  if (!budgetSeen) {
    points.push(
      makePoint({
        id: "hx_budget",
        type: "budget",
        text: "Budget not stated",
        label: "Missing",
        question: {
          text: "What budget range should we work within? It decides template versus custom build.",
          priority: 2,
          reason: "No figure anywhere in the request.",
        },
      }),
    );
  }

  if (!contentSeen) {
    points.push(
      makePoint({
        id: "hx_content",
        type: "content",
        text: "Source copy and assets not supplied",
        label: "Missing",
        question: {
          text: "Which content do you already have — copy, images, logo — and which should we produce?",
          priority: 4,
          reason: "Content ownership affects the schedule.",
        },
      }),
    );
  }

  for (const [type, text, question] of [
    ["deliverable", "Deliverable not specified", "What should be delivered?"],
    ["date", "Delivery date not specified", "When should the agreed deliverables be ready?"],
    ["responsibility", "Responsibilities not specified", "Who provides assets, feedback and final approval?"],
  ] as const) {
    if (!points.some(p => p.type === type)) points.push(makePoint({
      id: `hx_${type}_missing`, type, text, label: "Missing",
      question: { text: question, priority: 2, reason: "Required to scope the quote." },
    }));
  }
  return points;
}

function trim(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/* ------------------------------------------------------------------ */

/** Entry point used by /api/extract and /api/reply when no model is available. */
export function mockExtract(rawText: string): BriefPoint[] {
  if (looksLikeSample(rawText)) return bakeryPoints();
  return heuristicExtract(rawText);
}
