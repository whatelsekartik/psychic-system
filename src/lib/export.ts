/**
 * BriefReady — export builders (Markdown + plain text summary).
 */
import type { Brief, RankedQuestion } from "./types";

const TYPE_LABEL: Record<string, string> = {
  deliverable: "DELIVERABLE",
  feature: "FEATURE",
  constraint: "CONSTRAINT",
  date: "DATE",
  budget: "BUDGET",
  responsibility: "RESPONSIBILITY",
  content: "CONTENT",
};

function esc(text: string): string {
  return text.replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
}

function groups(brief: Brief) {
  return {
    confirmed: brief.points.filter((p) => p.label === "Confirmed"),
    unclear: brief.points.filter((p) => p.label === "Unclear"),
    missing: brief.points.filter((p) => p.label === "Missing"),
  };
}

export function toMarkdown(
  brief: Brief,
  rawText: string,
  ranked: RankedQuestion[],
): string {
  const { confirmed, unclear, missing } = groups(brief);
  const lines: string[] = [];

  lines.push("# BRIEFREADY — Structured Brief");
  lines.push("");
  lines.push(
    `> ${confirmed.length} confirmed · ${unclear.length} unclear · ${missing.length} missing · ${brief.conflicts.filter((c) => !c.resolved).length} open conflict(s)`,
  );
  lines.push("");
  lines.push("## Source copy");
  lines.push("");
  lines.push(`> ${esc(rawText) || "—"}`);
  lines.push("");

  const section = (title: string, list: typeof confirmed): void => {
    lines.push(`## ${title} (${list.length})`);
    lines.push("");
    if (list.length === 0) {
      lines.push("_None._");
      lines.push("");
      return;
    }
    for (const p of list) {
      const quote = p.quote ? ` — “${esc(p.quote)}”` : "";
      const note = p.verificationNote ? ` _(${p.verificationNote})_` : "";
      const neg = p.negationRisk ? " ⚠ NEGATION RISK" : "";
      lines.push(`- **[${TYPE_LABEL[p.type]}]** ${esc(p.text)}${quote}${note}${neg}`);
      if (p.question) lines.push(`  - Q: ${esc(p.question.text)}`);
    }
    lines.push("");
  };

  section("Confirmed", confirmed);
  section("Unclear", unclear);
  section("Missing", missing);

  lines.push(`## Conflicts (${brief.conflicts.length})`);
  lines.push("");
  if (brief.conflicts.length === 0) {
    lines.push("_None detected._");
    lines.push("");
  } else {
    for (const c of brief.conflicts) {
      lines.push(`### ${c.resolved ? "RESOLVED — " : ""}${esc(c.summary)}`);
      lines.push("");
      lines.push(`- A: “${esc(c.sideA.quote)}”`);
      lines.push(`- B: “${esc(c.sideB.quote)}”`);
      lines.push(`- Resolve by asking: ${esc(c.resolutionQuestion)}`);
      lines.push("");
    }
  }

  lines.push(`## Top questions (${Math.min(5, ranked.length)} of ${ranked.length})`);
  lines.push("");
  ranked.slice(0, 5).forEach((q, i) => {
    lines.push(`${i + 1}. ${esc(q.text)} _(${q.reason})_`);
  });
  lines.push("");

  return lines.join("\n");
}

export function toPlainText(
  brief: Brief,
  rawText: string,
  ranked: RankedQuestion[],
): string {
  const { confirmed, unclear, missing } = groups(brief);
  const lines: string[] = [];

  lines.push("BRIEFREADY — CLIENT BRIEF SUMMARY");
  lines.push("=".repeat(46));
  lines.push(`Confirmed: ${confirmed.length}   Unclear: ${unclear.length}   Missing: ${missing.length}`);
  lines.push("");
  lines.push("SOURCE");
  lines.push("-".repeat(46));
  lines.push(esc(rawText) || "-");
  lines.push("");

  const dump = (title: string, list: typeof confirmed): void => {
    lines.push(title);
    lines.push("-".repeat(46));
    if (list.length === 0) lines.push("  (none)");
    for (const p of list) {
      lines.push(`  [${TYPE_LABEL[p.type]}] ${esc(p.text)}`);
      if (p.quote) lines.push(`      "${esc(p.quote)}"`);
      if (p.verificationNote) lines.push(`      ! ${p.verificationNote}`);
      if (p.negationRisk) lines.push("      ! NEGATION RISK");
      if (p.question) lines.push(`      Q: ${esc(p.question.text)}`);
    }
    lines.push("");
  };

  dump("CONFIRMED", confirmed);
  dump("UNCLEAR", unclear);
  dump("MISSING", missing);

  lines.push("OPEN CONFLICTS");
  lines.push("-".repeat(46));
  const open = brief.conflicts.filter((c) => !c.resolved);
  if (open.length === 0) lines.push("  (none)");
  for (const c of open) {
    lines.push(`  * ${esc(c.summary)}`);
    lines.push(`      A: "${esc(c.sideA.quote)}"`);
    lines.push(`      B: "${esc(c.sideB.quote)}"`);
    lines.push(`      ASK: ${esc(c.resolutionQuestion)}`);
  }
  lines.push("");

  lines.push("TOP QUESTIONS");
  lines.push("-".repeat(46));
  ranked.slice(0, 5).forEach((q, i) => lines.push(`  ${i + 1}. ${esc(q.text)}`));
  lines.push("");

  return lines.join("\n");
}

export function questionsClipboard(ranked: RankedQuestion[], count = 5): string {
  return ranked
    .slice(0, count)
    .map((q, i) => `${i + 1}. ${q.text}`)
    .join("\n");
}
