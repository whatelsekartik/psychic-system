/**
 * BriefReady — strictly typed domain schemas.
 *
 * Every shape that crosses a boundary (LLM output, route handler body,
 * localStorage) is validated with Zod. The logic engine in `src/lib` only ever
 * operates on these inferred types, so it stays 100% deterministic and UI free.
 */
import { z } from "zod";

/* ------------------------------------------------------------------ *
 * Primitives
 * ------------------------------------------------------------------ */

export const GapLabelSchema = z.enum(["Confirmed", "Unclear", "Missing"]);
export type GapLabel = z.infer<typeof GapLabelSchema>;

export const PointTypeSchema = z.enum([
  "deliverable",
  "feature",
  "constraint",
  "date",
  "budget",
  "responsibility",
  "content",
]);
export type PointType = z.infer<typeof PointTypeSchema>;

export const VerificationSchema = z.enum(["verified", "downgraded", "not_required", "reviewed"]);
export type Verification = z.infer<typeof VerificationSchema>;

export const QuoteSourceSchema = z.enum(["client", "reply"]);
export type QuoteSource = z.infer<typeof QuoteSourceSchema>;

export const QuoteSpanSchema = z.object({
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});
export type QuoteSpan = z.infer<typeof QuoteSpanSchema>;

export const QuestionSchema = z.object({
  text: z.string(),
  priority: z.number().int().min(1).max(9),
  reason: z.string(),
});
export type Question = z.infer<typeof QuestionSchema>;

/* ------------------------------------------------------------------ *
 * BriefPoint
 * ------------------------------------------------------------------ */

export const BriefPointSchema = z.object({
  id: z.string(),
  type: PointTypeSchema,
  text: z.string(),
  label: GapLabelSchema,
  /** Verbatim claim taken from the source text (or the reply). */
  quote: z.string().nullable().default(null),
  /** Exact character offsets into the reference text for `quote`. */
  quoteSpan: QuoteSpanSchema.nullable().default(null),
  verification: VerificationSchema.default("not_required"),
  /** True when the verified quote contains negating language. */
  negationRisk: z.boolean().default(false),
  question: QuestionSchema.nullable().default(null),
  /** Points edited by the operator are never overwritten by the reply loop. */
  userEdited: z.boolean().default(false),
  /** Which document the verbatim quote was pulled from. */
  quoteSource: QuoteSourceSchema.default("client"),
  sourceId: z.string().nullable().default(null),
  /** Human readable reason for a downgrade / verification note. */
  verificationNote: z.string().nullable().default(null),
});
export type BriefPoint = z.infer<typeof BriefPointSchema>;

/* ------------------------------------------------------------------ *
 * Conflicts
 * ------------------------------------------------------------------ */

export const ConflictSideSchema = z.object({
  quote: z.string(),
  span: QuoteSpanSchema.nullable().default(null),
});
export type ConflictSide = z.infer<typeof ConflictSideSchema>;

export const ConflictItemSchema = z.object({
  id: z.string(),
  summary: z.string(),
  sideA: ConflictSideSchema,
  sideB: ConflictSideSchema,
  resolutionQuestion: z.string(),
  resolved: z.boolean().default(false),
  resolution: z.object({ quote: z.string(), span: QuoteSpanSchema, sourceId: z.string().nullable() }).optional(),
});
export type ConflictItem = z.infer<typeof ConflictItemSchema>;

export const BriefSchema = z.object({
  points: z.array(BriefPointSchema),
  conflicts: z.array(ConflictItemSchema),
});
export type Brief = z.infer<typeof BriefSchema>;

/* ------------------------------------------------------------------ *
 * Derived / runtime shapes (not persisted by the LLM, produced by the engine)
 * ------------------------------------------------------------------ */

export type ChangeKind =
  | "label"
  | "text"
  | "question"
  | "quote"
  | "added"
  | "resolved"
  | "conflict";

export interface ChangeLogEntry {
  id: string;
  pointId: string | null;
  title: string;
  field: ChangeKind;
  before: string;
  after: string;
}

export interface PatchResult {
  brief: Brief;
  changelog: ChangeLogEntry[];
  upgraded: number;
  added: number;
  resolved: number;
}

export interface RankedQuestion {
  key: string;
  priority: number;
  text: string;
  reason: string;
  kind: "conflict" | "point";
  refId: string;
}

export interface ExtractResult {
  points: BriefPoint[];
  conflicts: ConflictItem[];
  mode: "groq" | "openai" | "gemini" | "mock";
  model: string;
  note?: string;
}

/* ------------------------------------------------------------------ *
 * Constructors & coercion helpers
 * ------------------------------------------------------------------ */

let seq = 0;
export function uid(prefix = "pt"): string {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}_${seq.toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

type PointSeed = Partial<BriefPoint> & Pick<BriefPoint, "id" | "type" | "text" | "label">;

/** Fills every optional field with its schema default. */
export function makePoint(seed: PointSeed): BriefPoint {
  const base = {
    quote: null as string | null,
    quoteSpan: null as QuoteSpan | null,
    verification: "not_required" as const,
    negationRisk: false,
    question: null as Question | null,
    userEdited: false,
    quoteSource: "client" as const,
    sourceId: null,
    verificationNote: null as string | null,
  };
  // `seed` may omit any optional field; `base` guarantees the runtime shape.
  return { ...base, ...seed } as BriefPoint;
}

export function makeConflict(seed: {
  id: string;
  summary: string;
  sideA: ConflictSide;
  sideB: ConflictSide;
  resolutionQuestion: string;
  resolved?: boolean;
}): ConflictItem {
  return { resolved: false, ...seed };
}

export function emptyBrief(): Brief {
  return { points: [], conflicts: [] };
}

export function cloneBrief(brief: Brief): Brief {
  return JSON.parse(JSON.stringify(brief)) as Brief;
}

/* ---- lenient coercion of model output ---------------------------------- */

const TYPE_ALIASES: Record<string, PointType> = {
  deliverable: "deliverable",
  deliverables: "deliverable",
  scope: "deliverable",
  output: "deliverable",
  feature: "feature",
  functionality: "feature",
  page: "feature",
  constraint: "constraint",
  restriction: "constraint",
  style: "constraint",
  design: "constraint",
  requirement: "constraint",
  date: "date",
  deadline: "date",
  timeline: "date",
  duration: "date",
  budget: "budget",
  cost: "budget",
  price: "budget",
  money: "budget",
  responsibility: "responsibility",
  owner: "responsibility",
  dependency: "responsibility",
  content: "content",
  copy: "content",
  asset: "content",
  imagery: "content",
  text: "content",
};

function coerceLabel(value: unknown): GapLabel {
  const raw = String(value ?? "").trim().toLowerCase();
  if (raw === "missing" || raw === "gap" || raw === "unknown") return "Missing";
  if (raw === "unclear" || raw === "ambiguous" || raw === "vague" || raw === "partial")
    return "Unclear";
  return raw === "confirmed" ? "Confirmed" : "Unclear";
}

function coerceQuestion(value: unknown): Question | null {
  if (!value) return null;
  if (typeof value === "string") {
    const text = value.trim();
    return text ? { text, priority: 3, reason: "" } : null;
  }
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    const text = typeof o.text === "string" ? o.text.trim() : "";
    if (!text) return null;
    const priority =
      typeof o.priority === "number" && Number.isFinite(o.priority)
        ? Math.min(9, Math.max(1, Math.round(o.priority)))
        : 3;
    const reason = typeof o.reason === "string" ? o.reason : "";
    return { text, priority, reason };
  }
  return null;
}

function coerceSpan(value: unknown): QuoteSpan | null {
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  if (typeof o.start !== "number" || typeof o.end !== "number") return null;
  if (o.start < 0 || o.end <= o.start) return null;
  return { start: Math.round(o.start), end: Math.round(o.end) };
}

/**
 * Turns arbitrary (possibly messy) LLM output into well formed BriefPoints.
 * Anything unparseable is dropped rather than guessed at — the verification
 * pass downstream guarantees no unverified confirmation survives.
 */
export function coercePoints(raw: unknown): BriefPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: BriefPoint[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 80)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const text =
      typeof o.text === "string" && o.text.trim()
        ? o.text.trim()
        : typeof o.summary === "string" && o.summary.trim()
          ? o.summary.trim()
          : typeof o.point === "string" && o.point.trim()
            ? o.point.trim()
            : "";
    if (!text) continue;
    const typeKey = String(o.type ?? "").trim().toLowerCase();
    const type = TYPE_ALIASES[typeKey] ?? "deliverable";
    const quote =
      typeof o.quote === "string" && o.quote.trim() ? o.quote.trim().slice(0, 600) : null;
    let id = typeof o.id === "string" && o.id.trim() ? o.id.trim() : uid("pt");
    if (seen.has(id)) id = uid("pt");
    seen.add(id);
    out.push(
      makePoint({
        id,
        type,
        text: text.slice(0, 400),
        label: coerceLabel(o.label),
        quote,
        quoteSpan: coerceSpan(o.quoteSpan),
        question: coerceQuestion(o.question),
        userEdited: o.userEdited === true,
      }),
    );
  }
  return out;
}

export function coerceConflicts(raw: unknown): ConflictItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ConflictItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const summary = typeof o.summary === "string" ? o.summary.trim() : "";
    const question =
      typeof o.resolutionQuestion === "string" ? o.resolutionQuestion.trim() : "";
    if (!summary || !question) continue;
    const side = (value: unknown): ConflictSide => {
      const s = (value ?? {}) as Record<string, unknown>;
      const quote =
        typeof s.quote === "string" && s.quote.trim()
          ? s.quote.trim()
          : typeof s.text === "string"
            ? s.text
            : "";
      return { quote, span: coerceSpan(s.span) };
    };
    const sideA = side(o.sideA);
    const sideB = side(o.sideB);
    if (!sideA.quote || !sideB.quote) continue;
    out.push(
      makeConflict({
        id: typeof o.id === "string" && o.id ? o.id : uid("cf"),
        summary: summary.slice(0, 300),
        sideA,
        sideB,
        resolutionQuestion: question.slice(0, 600),
        resolved: o.resolved === true,
      }),
    );
  }
  return out;
}
