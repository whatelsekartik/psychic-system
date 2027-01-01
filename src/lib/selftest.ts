/**
 * BriefReady — engine self-test.
 *
 * Runs the pure logic layer against fixed fixtures. No network, no UI, no
 * database: the same functions the route handlers rely on, asserted in the
 * browser so a regression in verification, conflict detection, ranking or the
 * reply patch is visible on the page immediately.
 */
import {
  detectHeuristicConflicts,
  findQuoteSpan,
  hasNegationRisk,
  normalizeWithOffsetMap,
  rankQuestions,
  verifyBrief,
} from "./engine";
import { applyClientReply } from "./patch";
import { SAMPLE_BAKERY_TEXT, looksLikeSample, mockExtract } from "./mock";
import { emptyBrief, makePoint, type Brief, type BriefPoint } from "./types";

export interface CheckResult {
  group: string;
  name: string;
  passed: boolean;
  detail: string;
}

export interface SelfTestReport {
  checks: CheckResult[];
  groups: { name: string; passed: number; total: number }[];
  passed: number;
  failed: number;
  total: number;
}

/* ------------------------------------------------------------------ *
 * assertion helpers
 * ------------------------------------------------------------------ */

/** Asserts a truthy value — accepts spans/points that may be null or undefined. */
function ok(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

function eq(actual: unknown, expected: unknown, label: string): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label}: expected ${b}, got ${a}`);
}

/* ------------------------------------------------------------------ *
 * fixtures
 * ------------------------------------------------------------------ */

const raw = SAMPLE_BAKERY_TEXT;

function bakeryPoints(): BriefPoint[] {
  return mockExtract(raw);
}

function bakeryVerified(): BriefPoint[] {
  return verifyBrief(raw, bakeryPoints());
}

function bakeryConflicts() {
  return detectHeuristicConflicts(raw, bakeryVerified());
}

function rankingPoints(): BriefPoint[] {
  return [
    makePoint({
      id: "p_style",
      type: "constraint",
      text: "Brand styling unclear",
      label: "Unclear",
      quote: "keep it simple",
      question: { text: "Which colours and type should we use?", priority: 3, reason: "styling" },
    }),
    makePoint({
      id: "p_budget",
      type: "budget",
      text: "Budget not stated",
      label: "Missing",
      question: { text: "What budget should we design within?", priority: 2, reason: "no figure" },
    }),
    makePoint({
      id: "p_done",
      type: "deliverable",
      text: "Modern website confirmed",
      label: "Confirmed",
      quote: "a modern website",
    }),
  ];
}

function patchFixture(): Brief {
  return {
    points: [
      makePoint({
        id: "q1",
        type: "content",
        text: "Photography supplied by the client",
        label: "Unclear",
        quote: "We'll send the photos",
        quoteSpan: { start: 135, end: 156 },
        verification: "verified",
        question: { text: "Which photos, and by when?", priority: 3, reason: "assets" },
      }),
      makePoint({
        id: "q2",
        type: "constraint",
        text: "Simple single page",
        label: "Unclear",
        userEdited: true,
        question: { text: "Keep it to one page?", priority: 3, reason: "scope" },
      }),
    ],
    conflicts: [],
  };
}

const REPLY = "I'll send the photos on Friday. Budget is £2,000.";

function replyExtracted(): BriefPoint[] {
  return verifyBrief(REPLY, [
    makePoint({
      id: "x1",
      type: "content",
      text: "Photos supplied",
      label: "Confirmed",
      quote: "I'll send the photos on Friday.",
    }),
    makePoint({
      id: "x2",
      type: "budget",
      text: "Budget confirmed",
      label: "Confirmed",
      quote: "Budget is £2,000.",
    }),
  ]);
}

function runReplyPatch() {
  return applyClientReply(patchFixture(), raw, REPLY, replyExtracted());
}

/* ------------------------------------------------------------------ *
 * checks
 * ------------------------------------------------------------------ */

interface Check {
  group: string;
  name: string;
  run: () => string;
}

const CHECKS: Check[] = [
  /* ---------------- normalisation ---------------- */
  {
    group: "Normalisation",
    name: "lowercases and trims outer whitespace",
    run: () => {
      const n = normalizeWithOffsetMap("   Hi   THERE ");
      eq(n.normalized, "hi there", "normalized");
      return `"   Hi   THERE " → "${n.normalized}"`;
    },
  },
  {
    group: "Normalisation",
    name: "offset map points back at raw characters",
    run: () => {
      const n = normalizeWithOffsetMap("a  b");
      eq(n.normalized, "a b", "normalized");
      eq(n.offsets, [0, 1, 3], "offsets");
      return `collapsed space maps to raw index ${n.offsets[1]}, "b" maps to ${n.offsets[2]}`;
    },
  },
  {
    group: "Normalisation",
    name: "folds curly quotes and dashes",
    run: () => {
      const n = normalizeWithOffsetMap("“We’ll send” — photos");
      ok(n.normalized.includes('"we\'ll send"'), `curly quotes folded: ${n.normalized}`);
      ok(n.normalized.includes("-"), `em dash folded: ${n.normalized}`);
      return n.normalized;
    },
  },

  /* ---------------- grounding ---------------- */
  {
    group: "Grounding",
    name: "finds a verbatim quote and returns exact offsets",
    run: () => {
      const span = findQuoteSpan(raw, "just one page");
      ok(span, "quote not found");
      ok(raw.slice(span!.start, span!.end) === "just one page", `slice was "${raw.slice(span!.start, span!.end)}"`);
      return `chars ${span!.start}–${span!.end} = "just one page"`;
    },
  },
  {
    group: "Grounding",
    name: "matches across extra whitespace and case",
    run: () => {
      const span = findQuoteSpan(raw, "KEEP   it   SIMPLE");
      ok(span, "quote not found");
      ok(
        raw.slice(span!.start, span!.end) === "Keep it simple",
        `slice was "${raw.slice(span!.start, span!.end)}"`,
      );
      return `matched "Keep it simple" at ${span!.start}–${span!.end}`;
    },
  },
  {
    group: "Grounding",
    name: "matches curly apostrophes against straight ones",
    run: () => {
      const curly = "We’ll send the photos.";
      const span = findQuoteSpan(curly, "We'll send the photos");
      ok(span, "quote not found");
      return `matched at ${span!.start}–${span!.end}`;
    },
  },
  {
    group: "Grounding",
    name: "returns null when the quote is not in the text",
    run: () => {
      const span = findQuoteSpan(raw, "we need a mobile app");
      eq(span, null, "span");
      return "no fuzzy guessing — null";
    },
  },
  {
    group: "Grounding",
    name: "returns null for empty input",
    run: () => {
      eq(findQuoteSpan("", "x"), null, "empty haystack");
      eq(findQuoteSpan(raw, "   "), null, "empty needle");
      return "guarded";
    },
  },

  /* ---------------- verification ---------------- */
  {
    group: "Verification",
    name: "keeps a grounded Confirmed point verified",
    run: () => {
      const p = bakeryVerified()[0];
      eq(p.label, "Confirmed", "label");
      eq(p.verification, "verified", "verification");
      ok(p.quoteSpan !== null, "span missing");
      return `"${p.quote}" grounded at ${p.quoteSpan!.start}–${p.quoteSpan!.end}`;
    },
  },
  {
    group: "Verification",
    name: "force-downgrades an unfindable quote",
    run: () => {
      const [p] = verifyBrief(raw, [
        makePoint({
          id: "bad",
          type: "feature",
          text: "Mobile app",
          label: "Confirmed",
          quote: "we need an iOS app too",
        }),
      ]);
      eq(p.label, "Unclear", "label");
      eq(p.verification, "downgraded", "verification");
      ok(p.verificationNote === "Downgraded: Quote not found in client text", `note was "${p.verificationNote}"`);
      return p.verificationNote ?? "";
    },
  },
  {
    group: "Verification",
    name: "downgrades a Confirmed point with no quote",
    run: () => {
      const [p] = verifyBrief(raw, [
        makePoint({ id: "nq", type: "budget", text: "Budget is £2,000", label: "Confirmed" }),
      ]);
      eq(p.label, "Unclear", "label");
      eq(p.verification, "downgraded", "verification");
      return "nothing to prove it → Unclear";
    },
  },
  {
    group: "Verification",
    name: "leaves Missing points unverified",
    run: () => {
      const p = bakeryVerified().find((x) => x.label === "Missing");
      ok(p, "no Missing point in the sample");
      eq(p!.verification, "not_required", "verification");
      eq(p!.quoteSpan, null, "span");
      return `${p!.text} stays a gap`;
    },
  },
  {
    group: "Verification",
    name: "flags negation inside a verified quote",
    run: () => {
      const text = "Please do not include a blog on the site.";
      const [p] = verifyBrief(text, [
        makePoint({ id: "neg", type: "constraint", text: "No blog", label: "Confirmed", quote: "do not include a blog" }),
      ]);
      eq(p.verification, "verified", "verification");
      eq(p.negationRisk, true, "negationRisk");
      ok(hasNegationRisk(p.quote ?? ""), "hasNegationRisk");
      return `"${p.quote}" → negation risk`;
    },
  },
  {
    group: "Verification",
    name: "does not flag clean language",
    run: () => {
      eq(hasNegationRisk("customers can order and pay online"), false, "clean quote");
      eq(hasNegationRisk("no photos"), true, "negated quote");
      return "negation detection is selective";
    },
  },

  /* ---------------- conflicts ---------------- */
  {
    group: "Conflicts",
    name: "finds the two clashes in the bakery sample",
    run: () => {
      const c = bakeryConflicts();
      eq(c.length, 2, "conflict count");
      ok(c[0].summary.length > 0, "summary missing");
      ok(c[0].resolutionQuestion.length > 20, "resolution question too short");
      return c.map((x) => x.summary).join(" · ");
    },
  },
  {
    group: "Conflicts",
    name: "pairs two verbatim quotes with offsets",
    run: () => {
      const c = bakeryConflicts()[0];
      ok(c.sideA.quote.length > 0, "side A empty");
      ok(c.sideB.quote.length > 0, "side B empty");
      ok(c.sideA.span !== null && c.sideB.span !== null, "spans missing");
      ok(raw.slice(c.sideA.span!.start, c.sideA.span!.end).length > 0, "side A span out of range");
      return `"${c.sideA.quote}" vs "${c.sideB.quote}"`;
    },
  },
  {
    group: "Conflicts",
    name: "no clash when the brief is consistent",
    run: () => {
      const text = "We need a five page shop with a cart, checkout and accounts. Budget £6,000, launch in March. We will supply all photos.";
      const points = verifyBrief(text, mockExtract(text));
      eq(detectHeuristicConflicts(text, points).length, 0, "conflict count");
      return "no false positives";
    },
  },

  /* ---------------- ranking ---------------- */
  {
    group: "Ranking",
    name: "conflicts rank first at priority 1",
    run: () => {
      const ranked = rankQuestions(bakeryVerified(), bakeryConflicts());
      eq(ranked[0].priority, 1, "first priority");
      eq(ranked[0].kind, "conflict", "first kind");
      return `${ranked[0].reason}`;
    },
  },
  {
    group: "Ranking",
    name: "missing core items beat unclear styling",
    run: () => {
      const conflict = bakeryConflicts().slice(0, 1);
      const ranked = rankQuestions(rankingPoints(), conflict);
      const budget = ranked.findIndex((q) => q.refId === "p_budget");
      const style = ranked.findIndex((q) => q.refId === "p_style");
      ok(budget !== -1 && style !== -1, "fixtures missing from ranking");
      ok(budget < style, `budget (${budget}) should outrank styling (${style})`);
      eq(ranked[budget].priority, 2, "budget priority");
      return `budget at #${budget + 1}, styling at #${style + 1}`;
    },
  },
  {
    group: "Ranking",
    name: "confirmed points never ask a question",
    run: () => {
      const ranked = rankQuestions(rankingPoints(), []);
      ok(ranked.every((q) => q.refId !== "p_done"), "confirmed point leaked into ranking");
      return "confirmed points are skipped";
    },
  },

  /* ---------------- reply patch ---------------- */
  {
    group: "Reply patch",
    name: "upgrades an answered point from the reply",
    run: () => {
      const r = runReplyPatch();
      eq(r.upgraded, 1, "upgraded");
      eq(r.resolved, 1, "resolved");
      const p = r.brief.points.find((x) => x.id === "q1")!;
      eq(p.label, "Confirmed", "label");
      eq(p.quoteSource, "reply", "quoteSource");
      eq(p.question, null, "question");
      ok(p.quoteSpan !== null, "span missing");
      return `"${p.quote}" now grounded in the reply`;
    },
  },
  {
    group: "Reply patch",
    name: "never touches points the operator edited",
    run: () => {
      const r = runReplyPatch();
      const p = r.brief.points.find((x) => x.id === "q2")!;
      eq(p.label, "Unclear", "label");
      eq(p.userEdited, true, "userEdited");
      return "hand-edited point preserved";
    },
  },
  {
    group: "Reply patch",
    name: "appends genuinely new confirmed statements",
    run: () => {
      const r = runReplyPatch();
      eq(r.added, 1, "added");
      const added = r.brief.points.find((x) => x.type === "budget");
      ok(added, "no new point");
      eq(added!.quoteSource, "reply", "quoteSource");
      return `"${added!.quote}" added`;
    },
  },
  {
    group: "Reply patch",
    name: "logs a before → after change for each edit",
    run: () => {
      const r = runReplyPatch();
      ok(r.changelog.length >= 3, `only ${r.changelog.length} entries`);
      const label = r.changelog.find((c) => c.field === "label");
      ok(label, "no label entry");
      eq(label!.before, "Unclear", "before");
      eq(label!.after, "Confirmed", "after");
      return `${r.changelog.length} entries, e.g. ${label!.before} → ${label!.after}`;
    },
  },
  {
    group: "Reply patch",
    name: "does nothing when the reply answers nothing",
    run: () => {
      const r = applyClientReply(patchFixture(), raw, "thanks!", []);
      eq(r.upgraded, 0, "upgraded");
      eq(r.added, 0, "added");
      eq(r.changelog.length, 0, "changelog");
      return "no grounding, no change";
    },
  },

  /* ---------------- extractor ---------------- */
  {
    group: "Extractor",
    name: "serves the worked bakery extraction",
    run: () => {
      ok(looksLikeSample(raw), "sample not detected");
      const points = bakeryPoints();
      eq(points.length, 9, "point count");
      ok(points.some((p) => p.label === "Missing"), "no Missing gap");
      return `${points.length} points, ${points.filter((p) => p.label === "Confirmed").length} confirmed`;
    },
  },
  {
    group: "Extractor",
    name: "handles arbitrary copy without crashing",
    run: () => {
      const points = mockExtract("We need a shop with a cart and a budget of £3000 by June.");
      ok(points.length > 0, "no points extracted");
      return `${points.length} points from unseen copy`;
    },
  },
  {
    group: "Extractor",
    name: "empty brief is empty",
    run: () => {
      const b = emptyBrief();
      eq(b.points.length, 0, "points");
      eq(b.conflicts.length, 0, "conflicts");
      return "clean slate";
    },
  },
];

/* ------------------------------------------------------------------ *
 * runner
 * ------------------------------------------------------------------ */

let cached: SelfTestReport | null = null;

export function runSelfTests(): SelfTestReport {
  if (cached) return cached;

  const checks: CheckResult[] = CHECKS.map(({ group, name, run }) => {
    try {
      return { group, name, passed: true, detail: run() };
    } catch (error) {
      return {
        group,
        name,
        passed: false,
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  });

  const order: string[] = [];
  const byGroup = new Map<string, CheckResult[]>();
  for (const c of checks) {
    if (!byGroup.has(c.group)) {
      byGroup.set(c.group, []);
      order.push(c.group);
    }
    byGroup.get(c.group)!.push(c);
  }

  cached = {
    checks,
    groups: order.map((name) => {
      const list = byGroup.get(name)!;
      return {
        name,
        total: list.length,
        passed: list.filter((c) => c.passed).length,
      };
    }),
    passed: checks.filter((c) => c.passed).length,
    failed: checks.filter((c) => !c.passed).length,
    total: checks.length,
  };

  return cached;
}
