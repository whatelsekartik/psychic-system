/**
 * BriefReady — suggested demo replies.
 *
 * Builds realistic client answers from the points that are still open, so the
 * reply loop can be demonstrated with one click instead of the operator having
 * to invent a reply. Pure and deterministic: the same brief always suggests the
 * same replies.
 */
import type { BriefPoint } from "./types";

export interface SuggestedReply {
  label: string;
  text: string;
}

const OPEN = (p: BriefPoint): boolean => p.label !== "Confirmed";

/** True when the point is about ordering / paying online. */
function isCommerce(p: BriefPoint): boolean {
  return /order|pay|checkout|cart|basket|purchase|booking/i.test(`${p.text} ${p.quote ?? ""}`);
}

export function suggestReplies(points: BriefPoint[]): SuggestedReply[] {
  const open = points.filter(OPEN);
  if (open.length === 0) return [];

  const out: SuggestedReply[] = [];
  const has = (test: (p: BriefPoint) => boolean): boolean => open.some(test);

  if (has((p) => p.type === "budget")) {
    out.push({
      label: "💰 Budget",
      text: "Budget is £2,500 all in, excluding hosting.",
    });
  }

  if (has((p) => p.type === "date" || /asap|deadline|urgent|when/i.test(`${p.text} ${p.question?.text ?? ""}`))) {
    out.push({
      label: "📅 Timing",
      text: "We need it live in three weeks — the Friday after next works for launch.",
    });
  }

  if (has((p) => p.type === "content" || p.type === "responsibility")) {
    out.push({
      label: "🖼️ Assets",
      text: "I'll send the photos and the product copy on Friday, and you can draft the headlines.",
    });
  }

  if (has(isCommerce)) {
    out.push({
      label: "🛒 Scope",
      text: "Yes, keep it to one page for the look, but the order and payment flow has to work properly — a simple checkout, no customer accounts.",
    });
  }

  if (has((p) => p.type === "constraint" && !isCommerce(p))) {
    out.push({
      label: "🎨 Style",
      text: "Modern and friendly, cream and terracotta, big type, no sliders.",
    });
  }

  if (out.length === 0) {
    out.push({
      label: "✅ Confirm",
      text: "Yes, that's all correct — please go ahead exactly as you described.",
    });
  }

  return out.slice(0, 3);
}
