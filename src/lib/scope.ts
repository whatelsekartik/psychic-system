import { z } from "zod";
import { commercialRisk, concreteStatement, currentConflicts } from "./engine";
import { BriefSchema, type Brief, type BriefPoint } from "./types";

export const SourceRecordSchema = z.object({
  id: z.string(), text: z.string(), createdAt: z.string(),
});
export type SourceRecord = z.infer<typeof SourceRecordSchema>;
export const BaselineSchema = z.object({
  version: z.number().int().positive(),
  createdAt: z.string(),
  brief: BriefSchema,
  source: z.string() // immutable original request
});
export type ScopeBaseline = z.infer<typeof BaselineSchema>;

const CORE_TYPES = new Set(["budget", "date", "deliverable", "responsibility", "content"]);

export function quoteVerdict(brief: Brief, stale = false) {
  const blocked: string[] = [];
  const review: string[] = [];
  if (!brief.points.length) return { status: "Not started" as const, reasons: ["Analyze a request first."] };
  if (stale) blocked.push("Original request changed since analysis");
  for (const type of ["deliverable", "budget", "date", "responsibility"] as const) {
    if (!brief.points.some(p => p.type === type && p.label === "Confirmed" && concreteStatement(type, p.text) && !/\b(?:not specified|not stated|not supplied|unknown|missing)\b/i.test(p.text))) blocked.push(`Confirm ${type}`);
  }
  if (currentConflicts(brief.conflicts).some(c => !c.resolved)) blocked.push("Resolve open scope conflicts");
  for (const p of brief.points) {
    const risk = commercialRisk(p.type,p.quote??p.text);
    if (risk && p.verification !== "reviewed") {blocked.push(risk.reason + " " + risk.question);continue;}
    if (p.label !== "Confirmed" || !["verified", "reviewed"].includes(p.verification)) {
      (CORE_TYPES.has(p.type) ? blocked : review).push(p.text);
    }
  }
  const reasons = [...new Set([...blocked, ...review])];
  return { status: blocked.length ? "Blocked" as const : review.length ? "Needs review" as const : "Ready to quote" as const, reasons };
}

export type ScopeChange = { kind: "Added" | "Changed" | "Removed"; before?: BriefPoint; after?: BriefPoint };

export function compareScope(baseline: ScopeBaseline, current: Brief): ScopeChange[] {
  const changes: ScopeChange[] = [];
  const comparable = (p: BriefPoint) => JSON.stringify([p.type, p.text, p.label, p.quote, p.verification]);
  for (const before of baseline.brief.points) {
    const after = current.points.find(p => p.id === before.id);
    if (!after) changes.push({ kind: "Removed", before });
    else if (comparable(before) !== comparable(after)) changes.push({ kind: "Changed", before, after });
  }
  for (const after of current.points) {
    if (!baseline.brief.points.some(p => p.id === after.id)) changes.push({ kind: "Added", after });
  }
  return changes;
}

export function proposalDraft(baseline: ScopeBaseline) {
  const points = baseline.brief.points;
  const sections = [
    ["Agreed scope", ["deliverable", "feature"]],
    ["Constraints and exclusions", ["constraint"]],
    ["Budget and timing (subject to quotation)", ["budget", "date"]],
    ["Content and responsibilities", ["content", "responsibility"]],
  ] as const;
  return [
    "# BriefReady — draft proposal",
    `Based on local scope baseline v${baseline.version} · ${baseline.createdAt.slice(0, 10)}`,
    "Draft only. Not a client signature, final estimate, or contractual approval.",
    ...sections.flatMap(([title, types]) => [
      "", `## ${title}`,
      ...points.filter(p => (types as readonly string[]).includes(p.type)).map(p => `- ${p.text}`),
    ]),
    "", "## Acceptance criteria", "- [Define measurable acceptance criteria for each deliverable.]",
    "", "## Commercial terms", "- [Add final price, milestones, revisions and payment terms.]",
    "", "## Approval", "- [Client name, agreed version and date.]",
  ].join("\n");
}
