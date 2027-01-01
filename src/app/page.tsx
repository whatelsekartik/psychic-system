"use client";

import {
  ArrowRight,
  Check,
  Copy,
  Download,
  HardDrive,
  History,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import BriefColumn from "@/components/BriefColumn";
import { SelfTestPanel } from "@/components/SelfTestPanel";
import { ShortcutsOverlay } from "@/components/Shortcuts";
import {
  Backdrop,
  ClickSparks,
  ConfettiBurst,
  Mascot,
  Ticker,
  Wordmark,
  type Mood,
} from "@/components/fx";
import SourceColumn from "@/components/SourceColumn";
import NegotiationStudio, { type StudioView } from "@/components/NegotiationStudio";
import { emptyNegotiation, NegotiationSchema, StageSchema, event, type Negotiation } from "@/lib/negotiation";
import { Btn, cn, type ReplyMeta, type SourceMeta } from "@/components/ui";
import { rankQuestions } from "@/lib/engine";
import { BaselineSchema, SourceRecordSchema, compareScope, proposalDraft, quoteVerdict, type ScopeBaseline, type SourceRecord } from "@/lib/scope";
import { questionsClipboard, toMarkdown, toPlainText } from "@/lib/export";
import { SAMPLE_BAKERY_TEXT } from "@/lib/mock";
import { runSelfTests, type SelfTestReport } from "@/lib/selftest";
import {
  BriefSchema,
  emptyBrief,
  uid,
  type Brief,
  type BriefPoint,
  PointTypeSchema,
  makePoint,
  type ChangeLogEntry,
} from "@/lib/types";

type Tab = "brief" | "conflicts" | "checklist" | "questions";
type LeftTab = "request" | "reply";
type Busy = "extract" | "reply" | null;

const STORAGE_KEY = "briefready.workspace.v2";
const PROJECTS_KEY = "briefready.projects.v1";
const VIEWS: StudioView[] = ["Overview","Brief","Scope DNA","Negotiation","Client room","Black box","Delivery"];
type Project = { id: string; name: string };

interface StoredWorkspace {
  rawText: string;
  replyText: string;
  brief: Brief;
  checked: string[];
  changelog: ChangeLogEntry[];
  sourceMeta: SourceMeta | null;
  replyMeta: ReplyMeta | null;
  sourceSnapshot: string;
  replies: SourceRecord[];
  baselines: ScopeBaseline[];
  negotiation: Negotiation;
}

function readStore(storageKey: string): StoredWorkspace | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<StoredWorkspace>;
    const parsed = BriefSchema.safeParse(data.brief);
    if (!parsed.success) return null;
    return {
      rawText: typeof data.rawText === "string" ? data.rawText : "",
      replyText: typeof data.replyText === "string" ? data.replyText : "",
      brief: parsed.data,
      checked: Array.isArray(data.checked) ? data.checked.filter((x) => typeof x === "string") : [],
      changelog: Array.isArray(data.changelog) ? (data.changelog as ChangeLogEntry[]) : [],
      sourceMeta: (data.sourceMeta as SourceMeta | null) ?? null,
      replyMeta: (data.replyMeta as ReplyMeta | null) ?? null,
      sourceSnapshot: typeof data.sourceSnapshot === "string" ? data.sourceSnapshot : data.rawText ?? "",
      replies: (Array.isArray(data.replies) ? data.replies : []).flatMap(r => { const parsed = SourceRecordSchema.safeParse(r); return parsed.success ? [parsed.data] : []; }),
      negotiation: NegotiationSchema.safeParse(data.negotiation).data ?? emptyNegotiation(),
      baselines: (Array.isArray(data.baselines) ? data.baselines : []).flatMap(b => { const parsed = BaselineSchema.safeParse(b); return parsed.success ? [parsed.data] : []; }),
    };
  } catch {
    return null;
  }
}

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function shortLabel(text: string, max = 34): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function fallbackCopy(text: string, done: () => void): void {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    document.body.removeChild(area);
    done();
  } catch {
    /* clipboard unavailable */
  }
}

export default function HomePage() {
  const [projects,setProjects]=useState<Project[]>([{id:"default",name:"My first project"}]);
  const [active,setActive]=useState("default");
  const [ready,setReady]=useState(false);
  useEffect(()=>{const timer=window.setTimeout(()=>{try{const stored=JSON.parse(localStorage.getItem(PROJECTS_KEY)??"null");if(Array.isArray(stored?.projects)&&stored.projects.length){const valid=stored.projects.filter((p:Project)=>typeof p?.id==="string"&&typeof p?.name==="string");if(valid.length){setProjects(valid);setActive(valid.some((p:Project)=>p.id===stored.active)?stored.active:valid[0].id)}}}catch{}setReady(true)},0);return()=>clearTimeout(timer)},[]);
  useEffect(()=>{if(ready)try{localStorage.setItem(PROJECTS_KEY,JSON.stringify({projects,active}))}catch{}},[ready,projects,active]);
  const project=projects.find(p=>p.id===active)??projects[0];
  function create(){const name=window.prompt("Project name");if(!name?.trim())return;const p={id:uid("project"),name:name.trim().slice(0,120)};setProjects(old=>[...old,p]);setActive(p.id)}
  function rename(){const name=window.prompt("Rename project",project.name);if(name?.trim())setProjects(old=>old.map(p=>p.id===project.id?{...p,name:name.trim().slice(0,120)}:p))}
  if(!ready)return <main className="min-h-dvh grid place-items-center bg-cream font-mono text-sm">Opening your workspace…</main>
  return <Workspace key={project.id} project={project} projects={projects} onProject={setActive} onCreate={create} onRename={rename}/>;
}

function Workspace({project,projects,onProject,onCreate,onRename}:{project:Project;projects:Project[];onProject:(id:string)=>void;onCreate:()=>void;onRename:()=>void}) {
  const storageKey=project.id==="default"?STORAGE_KEY:`${STORAGE_KEY}.${project.id}`;
  const [view,setView]=useState<StudioView>("Overview");
  const [negotiation,setNegotiation]=useState<Negotiation>(emptyNegotiation);
  const [palette,setPalette]=useState(false);
  const [newPoint,setNewPoint]=useState(false);
  const [manualText,setManualText]=useState("");
  const [manualType,setManualType]=useState<BriefPoint["type"]>("feature");
  const [query,setQuery]=useState("");
  /* ---------------- state ---------------- */
  const [hydrated, setHydrated] = useState(false);
  const [rawText, setRawText] = useState("");
  const [replyText, setReplyText] = useState("");
  const [brief, setBrief] = useState<Brief>(emptyBrief);
  const [checked, setChecked] = useState<string[]>([]);
  const [changelog, setChangelog] = useState<ChangeLogEntry[]>([]);
  const [sourceMeta, setSourceMeta] = useState<SourceMeta | null>(null);
  const [replyMeta, setReplyMeta] = useState<ReplyMeta | null>(null);

  const [sourceSnapshot, setSourceSnapshot] = useState("");
  const [replies, setReplies] = useState<SourceRecord[]>([]);
  const [baselines, setBaselines] = useState<ScopeBaseline[]>([]);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [tab, setTab] = useState<Tab>("brief");
  const [leftTab, setLeftTab] = useState<LeftTab>("request");
  const [busy, setBusy] = useState<Busy>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [burst, setBurst] = useState(0);
  const [motion, setMotion] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [testsOpen, setTestsOpen] = useState(false);
  const [report, setReport] = useState<SelfTestReport | null>(null);

  const fire = useCallback(() => setBurst((n) => n + 1), []);

  /* ---------------- persistence ---------------- */
  useEffect(() => {
    // Read browser persistence after hydration, not during SSR.
    const timer = window.setTimeout(() => {
    const stored = readStore(storageKey);
    if (stored) {
      setRawText(stored.rawText);
      setReplyText(stored.replyText);
      setBrief(stored.brief);
      setChecked(stored.checked);
      setChangelog(stored.changelog);
      setSourceMeta(stored.sourceMeta);
      setReplyMeta(stored.replyMeta);
      setSourceSnapshot(stored.sourceSnapshot);
      setReplies(stored.replies);
      setBaselines(stored.baselines);
      setNegotiation(stored.negotiation);
      if (stored.changelog.length > 0) setLogOpen(true);
    }
    try {
      const pref=window.localStorage.getItem("briefready.motion.v2"); if(pref==="off")setMotion(false); else if(pref==="on")setMotion(true);
    } catch {
      /* ignore */
    }
    setHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem("briefready.motion.v2", motion ? "on" : "off");
    } catch {
      /* ignore */
    }
  }, [hydrated, motion]);

  useEffect(() => {
    if (!hydrated) return;
    const payload: StoredWorkspace = {
      rawText,
      replyText,
      brief,
      checked,
      changelog,
      sourceMeta,
      replyMeta, sourceSnapshot, replies, baselines, negotiation,
    };
    const timer = window.setTimeout(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
      setSavedAt(
        new Date().toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      );
    } catch {
      setSavedAt("unavailable");
    }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [hydrated, rawText, replyText, brief, checked, changelog, sourceMeta, replyMeta, sourceSnapshot, replies, baselines, negotiation, storageKey]);

  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 3800);
    return () => window.clearTimeout(t);
  }, [flash]);

  /* ---------------- derived ---------------- */
  const ranked = useMemo(
    () => rankQuestions(brief.points, brief.conflicts),
    [brief.points, brief.conflicts],
  );
  const activePointId = hoverId ?? selectedId;
  const openConflicts = brief.conflicts.filter((c) => !c.resolved).length;
  const confirmedCount = brief.points.filter((p) => p.label === "Confirmed").length;
  const stale = brief.points.length > 0 && rawText.trim() !== sourceSnapshot;
  const verdict = quoteVerdict(brief, stale);
  const baseline = baselines.at(-1);
  const scopeChanges = baseline ? compareScope(baseline, brief) : [];
  const mood: Mood = busy ? "busy" : brief.points.length > 0 ? "happy" : "idle";

  const tickerItems = [
    "Verbatim quotes only",
    "Source evidence, not AI certainty",
    `${brief.points.length} points on file`,
    "Gaps flagged, never guessed",
    `${ranked.length} questions to ask`,
    "Conflicts caught early",
    `${openConflicts} open conflict${openConflicts === 1 ? "" : "s"}`,
    "Workspace saved in this browser",
    verdict.status,
  ];

  /* ---------------- actions ---------------- */
  const analyze = useCallback(
    async (override?: string) => {
      const text = (override ?? rawText).trim();
      if (!text) {
        setFlash("Paste a request first.");
        return;
      }
      if (busy !== null) return;
      setBusy("extract");
      try {
        const res = await fetch("/api/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rawText: text }),
        });
        const data = (await res.json()) as {
          points?: BriefPoint[];
          conflicts?: Brief["conflicts"];
          mode?: string;
          model?: string;
          note?: string;
          error?: string;
        };
        if (!res.ok || data.error) throw new Error(data.error ?? "Extraction failed");

        const points = data.points ?? [];
        const conflicts = data.conflicts ?? [];
        setBrief({ points, conflicts });
        setSourceSnapshot(text);
        setNegotiation(n=>({...n,stage:"Understand",journal:[...n.journal,event("Request analyzed",`${points.length} extracted points`,"capture",uid("evt"))]}));
        setSourceMeta({ mode: data.mode ?? "mock", model: data.model ?? "—", note: data.note });
        setChangelog([]);
        setChecked([]);
        setReplyMeta(null);
        setSelectedId(null);
        setTab("brief");
        setFlash(
          `✨ ${points.length} points · ${points.filter((p) => p.label === "Confirmed").length} confirmed · ${conflicts.length} conflict${conflicts.length === 1 ? "" : "s"}`,
        );
      } catch (error) {
        setFlash(`Analysis failed — ${error instanceof Error ? error.message : "unknown error"}`);
      } finally {
        setBusy(null);
      }
    },
    [rawText, busy],
  );

  const runReply = useCallback(async () => {
    if (!replyText.trim()) {
      setFlash("Paste the client's reply first.");
      return;
    }
    if (busy !== null || stale) { if (stale) setFlash("Re-analyze the changed source first."); return; }
    const sourceId = uid("reply");
    setBusy("reply");
    try {
      const res = await fetch("/api/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPoints: brief.points,
          conflicts: brief.conflicts,
          replyText,
          originalText: sourceSnapshot,
          sourceId,
        }),
      });
      const data = (await res.json()) as {
        brief?: Brief;
        changelog?: ChangeLogEntry[];
        upgraded?: number;
        added?: number;
        resolved?: number;
        mode?: string;
        model?: string;
        note?: string;
        error?: string;
      };
      if (!res.ok || data.error) throw new Error(data.error ?? "Reply loop failed");

      setBrief(data.brief ?? brief);
      setChangelog(prev => [...(data.changelog ?? []), ...prev]);
      setReplies(prev => [...prev, { id: sourceId, text: replyText, createdAt: new Date().toISOString() }]);
      setNegotiation(n=>({...n,journal:[...n.journal,event("Client reply processed",`${data.changelog?.length??0} field changes`,"decision",uid("evt"))]}));
      setReplyMeta({
        upgraded: data.upgraded ?? 0,
        added: data.added ?? 0,
        resolved: data.resolved ?? 0,
        mode: data.mode ?? "mock",
        model: data.model ?? "—",
        note: data.note,
      });
      setLogOpen(true);
      const changes = data.changelog?.length ?? 0;
      if (changes > 0) fire();
      setFlash(
        changes > 0
          ? `🎉 Reply patched — ${changes} change${changes === 1 ? "" : "s"}`
          : "Reply read — nothing matched the open questions",
      );
    } catch (error) {
      setFlash(`Reply loop failed — ${error instanceof Error ? error.message : "unknown error"}`);
    } finally {
      setBusy(null);
    }
  }, [brief, replyText, sourceSnapshot, stale, busy, fire]);

  const updatePoint = useCallback((id: string, patch: Partial<BriefPoint>) => {
    if(patch.label) setNegotiation(n=>({...n,journal:[...n.journal,event("Requirement reviewed",`${id}: ${patch.label}`,"decision",uid("evt"))]}));
    setBrief((prev) => ({
      ...prev,
      points: prev.points.map((p) => {
        if (p.id !== id) return p;
        const next = { ...p, ...patch };
        // Editing text invalidates the old machine-grounding claim. An explicit
        // Confirmed selection is recorded as operator review, not client evidence.
        if (patch.text !== undefined && patch.text !== p.text) return { ...next, label: "Unclear", verification: "downgraded", userEdited: true, verificationNote: "Edited by operator; review before confirming." };
        if (patch.label !== undefined) return { ...next, userEdited: true, verification: patch.label === "Confirmed" ? "reviewed" : "downgraded", verificationNote: patch.label === "Confirmed" ? "Reviewed by operator; not an independent client approval." : null };
        return next;
      }),
    }));
  }, []);

  const toggleResolve = useCallback(
    (id: string) => {
      const target = brief.conflicts.find((c) => c.id === id);
      if (!target) return;
      const nextResolved = !target.resolved;
      setBrief((prev) => ({
        ...prev,
        conflicts: prev.conflicts.map((c) =>
          c.id === id ? { ...c, resolved: nextResolved } : c,
        ),
      }));
      setChangelog((log) => [
        {
          id: uid("chg"),
          pointId: null,
          title: `Conflict · ${shortLabel(target.summary)}`,
          field: "conflict",
          before: target.resolved ? "resolved" : "open",
          after: nextResolved ? "resolved" : "reopened",
        },
        ...log,
      ]);
      if (nextResolved && brief.conflicts.every((c) => c.id === id || c.resolved)) {
        fire();
        setFlash("🕊️ Every conflict resolved!");
      }
    },
    [brief.conflicts, fire],
  );

  const toggleChecked = useCallback(
    (id: string) => {
      const ids = brief.points
        .filter((p) => p.type === "deliverable" || p.type === "feature")
        .map((p) => p.id);
      const adding = !checked.includes(id);
      const next = adding ? [...checked, id] : checked.filter((x) => x !== id);
      setChecked(next);
      if (adding && ids.length > 0 && ids.every((x) => next.includes(x))) {
        fire();
        setFlash("🚀 Checklist complete — ship it!");
      }
    },
    [brief.points, checked, fire],
  );

  const copyQuestions = useCallback(() => {
    const text = questionsClipboard(ranked, 5);
    const done = () => {
      setCopied(true);
      fire();
      setFlash("📋 Top 5 questions copied to the clipboard.");
      window.setTimeout(() => setCopied(false), 1800);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }, [ranked, fire]);

  const copyBrief = useCallback(() => {
    const text = toMarkdown(brief, rawText, ranked);
    const done = () => {
      fire();
      setFlash("📋 Brief copied as Markdown.");
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }, [brief, rawText, ranked, fire]);

  function addManualPoint(text: string, type: BriefPoint["type"]="feature") {
    if(!text.trim())return;
    const point=makePoint({id:uid("manual"),type,text:text.trim(),label:"Unclear",userEdited:true,question:{text:`Confirm this scope item: ${text.trim()}`,priority:2,reason:"Operator-proposed requirement."}});
    setBrief(prev=>({...prev,points:[...prev.points,point]}));
    setNegotiation(n=>({...n,journal:[...n.journal,event("Scope point proposed",point.text,"scope",uid("evt"))]}));
    setSelectedId(point.id);setTab("brief");setView("Brief");setNewPoint(false);setManualText("");
  }
  function lockScope() {
    if (verdict.status !== "Ready to quote") return;
    const nextVersion=(baselines.at(-1)?.version??0)+1;
    setBaselines(prev => [...prev, { version: nextVersion, createdAt: new Date().toISOString(), brief: structuredClone(brief), source: sourceSnapshot }]);
    setNegotiation(n=>({...n,stage:"Lock",criteria:n.criteria.map(c=>({...c,result:"Pending",evidence:""})),journal:[...n.journal,event("Scope baseline locked",`Version ${nextVersion}`,"scope",uid("evt"))]}));
    setScopeOpen(true);
    setFlash("Scope baseline saved locally. Client approval is still separate.");
  }

  const runTests = useCallback(() => {
    const r = runSelfTests();
    setReport(r);
    setTestsOpen(true);
    if (r.failed === 0) {
      fire();
      setFlash(`🧪 ${r.passed}/${r.total} engine checks passing`);
    } else {
      setFlash(`🧪 ${r.failed} engine check${r.failed === 1 ? "" : "s"} failing — see the panel`);
    }
  }, [fire]);

  const loadSample = useCallback(() => {
    if ((brief.points.length || baselines.length) && !window.confirm("Replace the current workspace with the bakery sample? Export it first if needed.")) return;
    setBaselines([]);
    setReplies([]);
    setNegotiation(emptyNegotiation());
    setView("Brief");
    setRawText(SAMPLE_BAKERY_TEXT);
    setReplyText("");
    setBrief(emptyBrief());
    setChangelog([]);
    setChecked([]);
    setReplyMeta(null);
    setSelectedId(null);
    setLeftTab("request");
    setFlash("🥐 Sample loaded — analyzing the bakery request…");
    void analyze(SAMPLE_BAKERY_TEXT);
  }, [analyze, brief.points.length, baselines.length]);

  const clearAll = useCallback(() => {
    if (!window.confirm("Clear all local brief, reply history and scope baselines?")) return;
    setBaselines([]);
    setReplies([]);
    setSourceSnapshot("");
    setNegotiation(emptyNegotiation());
    setRawText("");
    setReplyText("");
    setBrief(emptyBrief());
    setChangelog([]);
    setChecked([]);
    setSourceMeta(null);
    setReplyMeta(null);
    setSelectedId(null);
    setLogOpen(false);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
    setSavedAt(null);
    setFlash("🧹 Workspace cleared — local copy removed.");
  }, [storageKey]);

  /* ---------------- keyboard shortcuts ---------------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase()==="k") {e.preventDefault();setPalette(v=>!v);setQuery("");return;}
      if (palette) {if(e.key==="Escape")setPalette(false);return;}
      const t = e.target as HTMLElement | null;
      const typing =
        !!t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable);
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "?") {
        e.preventDefault();
        setHelpOpen((v) => !v);
        return;
      }
      if (e.key === "Escape") {
        setHelpOpen(false);
        setTestsOpen(false);
        return;
      }
      if (helpOpen) return;

      const k = e.key.toLowerCase();
      if (k === "a") {
        e.preventDefault();
        void analyze();
      } else if (k === "r") {
        e.preventDefault();
        void runReply();
      } else if (k === "c") {
        e.preventDefault();
        copyQuestions();
      } else if (k === "b") {
        e.preventDefault();
        copyBrief();
      } else if (k === "l") {
        e.preventDefault();
        setLogOpen((v) => !v);
      } else if (k === "t") {
        e.preventDefault();
        runTests();
      } else if (k === "m") {
        e.preventDefault();
        setMotion((v) => !v);
      } else if (e.key === "1") {
        setTab("brief");
      } else if (e.key === "2") {
        setTab("conflicts");
      } else if (e.key === "3") {
        setTab("checklist");
      } else if (e.key === "4") {
        setTab("questions");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [analyze, runReply, copyQuestions, copyBrief, runTests, helpOpen, palette]);

  const statusWord =
    busy === "extract"
      ? "Analyzing…"
      : busy === "reply"
        ? "Reading reply…"
        : brief.points.length > 0
          ? verdict.status
          : "Waiting for a request";

  /* ---------------- render ---------------- */
  return (
    <div
      className={cn(
        "relative flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden",
        !motion && "motion-off",
      )}
    >
      <Backdrop />
      <Ticker items={tickerItems} />

      <div className="relative z-10 flex flex-1 flex-col gap-4 p-3 sm:p-4 lg:min-h-0 lg:overflow-hidden lg:p-5">
        {/* ============ TOP BAR ============ */}
        <header className="brut shadow-lime animate-drop-in relative flex shrink-0 flex-wrap items-center gap-x-5 gap-y-3 rounded-[22px] bg-white px-4 py-3 sm:px-5">
          <div className="flex items-center gap-4">
            <Mascot mood={mood} />
            <div className="min-w-0">
              <h1 className="text-[clamp(22px,2.7vw,34px)]">
                <Wordmark />
              </h1>
              <p className="mt-2 hidden font-mono text-[11.5px] font-bold uppercase tracking-wider text-mute sm:block">
                Messy client request → evidence-linked scope
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:ml-auto">
            <div className={cn("brut-xs rounded-xl px-3 py-2", verdict.status === "Ready to quote" ? "bg-green-tint" : "bg-yellow")} title={verdict.reasons.join("; ")}>
              <p className="font-mono text-[10px] font-bold uppercase">Quote readiness</p>
              <strong className="text-sm">{verdict.status}</strong>
              <p className="text-xs">{verdict.reasons.length ? verdict.reasons[0] : `${confirmedCount} confirmed · ${openConflicts} open conflicts`}</p>
            </div>

            <span
              role="status"
              className="brut-xs inline-flex items-center gap-2.5 rounded-xl bg-white px-3.5 py-2.5 font-mono text-[11.5px] font-bold uppercase"
            >
              <span
                className={cn(
                  "size-3.5 border-2 border-ink",
                  busy
                    ? "animate-blink-dot bg-orange"
                    : brief.points.length
                      ? "bg-green"
                      : "bg-white",
                )}
                aria-hidden
              />
              {statusWord}
            </span>

            <Btn
              tone="yellow"
              onClick={loadSample}
              disabled={busy !== null}
              wiggle={!rawText && !brief.points.length}
            >
              <span aria-hidden>🥐</span> Load Sample: Bakery
            </Btn>
            <Btn onClick={clearAll} disabled={busy !== null} title="Clear the workspace">
              <Trash2 size={15} strokeWidth={2.8} />
              Clear
            </Btn>
          </div>
        </header>

        <div className="brut animate-drop-in rounded-xl bg-white p-2 flex flex-wrap items-center gap-2">
          <select aria-label="Active project" className="max-w-[220px] rounded-lg border-2 border-ink bg-cream px-2 py-1.5 font-bold text-sm" value={project.id} disabled={busy!==null} onChange={e=>onProject(e.target.value)}>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <Btn disabled={busy!==null} onClick={onCreate}>+ Project</Btn><button className="text-xs font-bold underline" onClick={onRename}>Rename</button>
          <nav className="flex flex-1 flex-wrap gap-1" aria-label="Workspace sections">{VIEWS.map(v=><button key={v} aria-current={view===v?"page":undefined} onClick={()=>setView(v)} className={cn("rounded-lg border-2 px-2.5 py-1.5 text-sm font-bold transition-transform hover:-translate-y-0.5",view===v?"border-ink bg-yellow shadow-[2px_2px_0_var(--color-ink)]":"border-transparent hover:border-ink")}>{v}</button>)}</nav>
          <Btn onClick={()=>{setPalette(true);setQuery("")}}>⌘ K</Btn>
        </div>
        <div className="flex flex-wrap items-center gap-1 px-1">{StageSchema.options.map((stage,i)=><button key={stage} className={cn("rounded-md px-2 py-1 text-[11px] font-mono uppercase font-bold",negotiation.stage===stage?"bg-ink text-white":"bg-white/50")} onClick={()=>{setNegotiation(n=>({...n,stage,journal:[...n.journal,event("Stage selected",stage,"project",uid("evt"))]}));setView((["Brief","Brief","Negotiation","Client room","Delivery","Delivery","Delivery"] as StudioView[])[i])}}>{i+1} · {stage}</button>)}</div>
        <p className="px-1 text-xs text-mute">Privacy: your workspace is saved locally; Analyze and Reply send text to the server and any configured AI provider. Avoid confidential data without permission.</p>
        {stale && <p role="alert" className="rounded-lg border-2 border-ink bg-yellow px-3 py-2 text-sm font-bold">Request changed. Re-analyze before applying replies or locking a scope.</p>}
        {/* ============ WORKSPACE ============ */}
        {view==="Brief"?<main className="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-5">
          <SourceColumn
            leftTab={leftTab}
            setLeftTab={setLeftTab}
            rawText={rawText}
            setRawText={setRawText}
            replyText={replyText}
            setReplyText={setReplyText}
            brief={brief}
            activePointId={activePointId}
            onHoverPoint={setHoverId}
            onSelectPoint={(id) => setSelectedId((prev) => (prev === id ? null : id))}
            onAnalyze={() => void analyze()}
            onRunReply={() => void runReply()}
            onSuggestReply={(text) => {
              setReplyText(text);
              setFlash("💬 Demo reply pasted — run the loop.");
            }}
            busy={busy}
            sourceMeta={sourceMeta}
            replyMeta={replyMeta}
            lastChangelogCount={changelog.length}
          />

          <BriefColumn
            brief={brief}
            tab={tab}
            setTab={setTab}
            activePointId={activePointId}
            onHoverPoint={setHoverId}
            onSelectPoint={(id) => setSelectedId((prev) => (prev === id ? null : id))}
            onUpdatePoint={updatePoint}
            onResolveConflict={toggleResolve}
            checked={checked}
            onToggleChecked={toggleChecked}
            ranked={ranked}
            onCopyQuestions={copyQuestions}
            copied={copied}
          />
        </main>:<main className="min-h-[55vh] lg:min-h-0 lg:flex-1 lg:overflow-hidden"><NegotiationStudio view={view} project={project.name} brief={brief} data={negotiation} setData={setNegotiation} baselines={baselines} source={sourceSnapshot} ranked={ranked} changelog={changelog} onView={setView} onInspect={id=>{setSelectedId(id);setTab("brief");setView("Brief")}} onLock={lockScope} onAddPoint={text=>addManualPoint(text)} onReply={text=>{setReplyText(text);setLeftTab("reply");setView("Brief")}} stale={stale} notify={setFlash}/></main>}

        {/* ============ ACTION BAR ============ */}
        {view==="Brief"&&<footer className="brut shadow-lime animate-drop-in shrink-0 overflow-hidden rounded-[22px] bg-white [animation-delay:200ms]">
          {scopeOpen ? (
            <section className="thin-scroll max-h-[25vh] overflow-auto border-b-2 border-ink bg-cream p-4">
              <div className="flex items-center justify-between"><h2 className="font-extrabold">Scope baseline {baseline ? `v${baseline.version}` : "not locked"}</h2><button onClick={() => setScopeOpen(false)} aria-label="Close scope panel"><X size={18}/></button></div>
              <p className="mt-1 text-xs">Local review only, not client signature. Lock only when all blocking issues are addressed.</p>
              {verdict.reasons.length > 0 && <ul className="mt-2 space-y-1 text-sm">{verdict.reasons.map(r => <li key={r}>• {r}</li>)}</ul>}
              {baseline && <><h3 className="mt-3 font-bold">{scopeChanges.length ? `${scopeChanges.length} changes since v${baseline.version}` : "No changes since baseline"}</h3>
                <ul className="space-y-1 text-sm">{scopeChanges.map((c, i) => <li key={i}><b>{c.kind}</b> {c.before?.text}{c.before && c.after ? " → " : ""}{c.after?.text}</li>)}</ul>
              </>}
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn tone="green" disabled={verdict.status !== "Ready to quote" || !!baseline && scopeChanges.length === 0} onClick={lockScope}>Lock {baseline ? "new version" : "scope"}</Btn>
                {baseline && <Btn onClick={() => download(`briefready-v${baseline.version}-proposal.md`, proposalDraft(baseline), "text/markdown")}>Export proposal draft</Btn>}
                {baseline && <Btn onClick={() => download("briefready-baselines.json", JSON.stringify({ baselines, replies }, null, 2), "application/json")}>Export scope history</Btn>}
              </div>
            </section>
          ) : null}
          {historyOpen ? (
            <section className="thin-scroll max-h-[25vh] overflow-auto border-b-2 border-ink bg-white p-4">
              <div className="flex items-center justify-between"><h2 className="font-extrabold">Client reply history</h2><button onClick={() => setHistoryOpen(false)} aria-label="Close reply history"><X size={18}/></button></div>
              {replies.length === 0 ? <p>No replies processed yet.</p> : replies.map((r, i) => <details key={r.id} className="mt-2 border-b border-ink pb-2"><summary className="cursor-pointer text-sm font-bold">Reply {i+1} · {new Date(r.createdAt).toLocaleString()}</summary><p className="whitespace-pre-wrap text-sm">{r.text}</p><ul className="mt-1 text-xs">{brief.points.filter(p => p.sourceId === r.id).map(p => <li key={p.id}>• {p.text}</li>)}</ul></details>)}
            </section>
          ) : null}
          {logOpen ? (
            <div className="thin-scroll max-h-[20vh] overflow-y-auto border-b-[3px] border-ink bg-cream px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2.5">
                <span className="brut-xs flex size-9 items-center justify-center rounded-lg bg-lilac">
                  <History size={16} strokeWidth={2.8} />
                </span>
                <h2 className="text-[19px] font-extrabold tracking-tight">Change log</h2>
                <span className="rounded-full border-2 border-ink bg-white px-2.5 py-0.5 font-mono text-[11.5px] font-bold uppercase">
                  before → after · {changelog.length}
                </span>
                <button
                  type="button"
                  onClick={() => setLogOpen(false)}
                  className="brut-xs lift press ml-auto flex size-9 items-center justify-center rounded-lg bg-white"
                  aria-label="Close change log"
                >
                  <X size={16} strokeWidth={3} />
                </button>
              </div>
              {changelog.length === 0 ? (
                <p className="mt-3 rounded-xl border-[2.5px] border-dashed border-ink bg-white px-4 py-3 text-[14px] font-semibold text-mute">
                  Nothing changed yet. Run the client reply loop and every upgrade, resolution and
                  addition shows up here with its before → after state. 📝
                </p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {changelog.map((entry, i) => (
                    <li
                      key={entry.id}
                      style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}
                      className="brut-xs animate-slam-right grid gap-x-4 gap-y-1 rounded-xl bg-white px-3.5 py-2.5 sm:grid-cols-[minmax(0,210px)_minmax(0,1fr)]"
                    >
                      <span className="text-[13px] font-extrabold">{entry.title}</span>
                      <span className="text-[13px] leading-[2]">
                        <span className="rounded-md border-2 border-ink bg-pink-tint px-2 py-0.5 font-mono text-[12px] line-through decoration-2">
                          {entry.before}
                        </span>
                        <ArrowRight
                          size={15}
                          strokeWidth={3.5}
                          className="mx-1.5 inline text-blue"
                          aria-hidden
                        />
                        <span className="rounded-md border-2 border-ink bg-green-tint px-2 py-0.5 font-mono text-[12px] font-bold">
                          {entry.after}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {testsOpen && report ? (
          <SelfTestPanel report={report} onClose={() => setTestsOpen(false)} />
        ) : null}

        <div className="flex flex-wrap items-center gap-2.5 px-4 py-3 sm:px-5">
            <Btn tone="yellow" onClick={()=>setNewPoint(true)}>+ Requirement</Btn>
            <Btn tone="green" onClick={() => setScopeOpen(v => !v)}>Scope lock {baseline ? `v${baseline.version}` : ""}</Btn>
            <Btn onClick={() => setHistoryOpen(v => !v)}>Replies ({replies.length})</Btn>
            <Btn onClick={() => setLogOpen((v) => !v)} tone="lilac">
              <History size={15} strokeWidth={2.8} />
              {logOpen ? "Hide change log" : "Change log"}
              <span className="rounded-full border-2 border-ink bg-white px-1.5 py-px font-mono text-[11px] leading-tight">
                {changelog.length}
              </span>
            </Btn>
            <Btn
              onClick={() => {
                download("briefready-brief.md", toMarkdown(brief, rawText, ranked), "text/markdown");
                setFlash("⬇️ Exported briefready-brief.md");
              }}
              disabled={brief.points.length === 0}
            >
              <Download size={15} strokeWidth={2.8} />
              Export Markdown
            </Btn>
            <Btn
              onClick={() => {
                download("briefready-summary.txt", toPlainText(brief, rawText, ranked), "text/plain");
                setFlash("⬇️ Exported briefready-summary.txt");
              }}
              disabled={brief.points.length === 0}
            >
              <Download size={15} strokeWidth={2.8} />
              Export Text
            </Btn>
            <Btn onClick={copyQuestions} disabled={ranked.length === 0}>
              {copied ? <Check size={15} strokeWidth={3.5} /> : <Copy size={15} strokeWidth={2.8} />}
              {copied ? "Copied!" : "Copy questions"}
            </Btn>
            <Btn onClick={copyBrief} disabled={brief.points.length === 0} title="Copy the whole brief as Markdown">
              <Copy size={15} strokeWidth={2.8} />
              Copy brief
            </Btn>
            <Btn onClick={runTests} tone={report && report.failed === 0 ? "green" : "white"}>
              <span aria-hidden>🧪</span>
              {report ? `Self-test ${report.passed}/${report.total}` : "Self-test"}
            </Btn>
            <Btn
              onClick={() => setMotion((v) => !v)}
              tone={motion ? "pink" : "white"}
              title="Toggle animations"
            >
              <span aria-hidden>{motion ? "⚡" : "🛑"}</span>
              Motion {motion ? "on" : "off"}
            </Btn>
            <Btn onClick={() => setHelpOpen(true)} title="Keyboard shortcuts">
              <span aria-hidden>⌨️</span>
              ?
            </Btn>

            <span
              className="brut-xs ml-auto inline-flex items-center gap-2.5 rounded-xl bg-cream px-3.5 py-2 font-mono text-[11.5px] font-bold uppercase"
              title="Workspace is saved locally. Analyze/reply sends text to the server and configured AI provider."
            >
              <HardDrive size={14} strokeWidth={2.8} aria-hidden />
              <span
                className={cn(
                  "size-3 border-2 border-ink",
                  savedAt ? "animate-blink-dot bg-green" : "bg-white",
                )}
                aria-hidden
              />
              {savedAt ? `Saved in this browser · ${savedAt}` : "localStorage idle"}
            </span>
          </div>
        </footer>}
        {view!=="Brief"&&<footer className="flex items-center justify-between gap-3 rounded-xl border-2 border-ink bg-white px-3 py-2 text-xs"><span>{savedAt?"Saved locally · "+savedAt:"Local workspace"}</span><Btn tone={motion?"pink":"white"} onClick={()=>setMotion(v=>!v)}>{motion?"⚡ Motion on":"Motion off"}</Btn></footer>}
      </div>
      {newPoint&&<div role="dialog" aria-modal="true" aria-label="Add requirement" className="fixed inset-0 z-[100] grid place-items-center bg-black/40 p-4"><section className="brut w-full max-w-md rounded-2xl bg-white p-5"><h2 className="text-xl font-extrabold">Propose a scope item</h2><p className="text-xs text-mute">This starts as unclear until reviewed. It does not change a locked baseline.</p><select className="my-3 w-full rounded-lg border-2 border-ink p-2" value={manualType} onChange={e=>setManualType(PointTypeSchema.parse(e.target.value))}>{PointTypeSchema.options.map(t=><option key={t}>{t}</option>)}</select><textarea autoFocus className="w-full rounded-lg border-2 border-ink p-3" rows={4} value={manualText} onChange={e=>setManualText(e.target.value)} placeholder="What would be added or changed?"/><div className="mt-3 flex justify-end gap-2"><Btn onClick={()=>setNewPoint(false)}>Cancel</Btn><Btn tone="green" disabled={!manualText.trim()} onClick={()=>addManualPoint(manualText,manualType)}>Add proposal</Btn></div></section></div>}
      {palette&&<div role="dialog" aria-modal="true" aria-label="Command palette" className="fixed inset-0 z-[100] grid place-items-start bg-black/40 p-4 pt-[15vh]" onClick={()=>setPalette(false)}><div className="brut w-full max-w-lg mx-auto rounded-2xl bg-white p-4" onClick={e=>e.stopPropagation()}><div className="flex items-center justify-between"><h2 className="font-extrabold">Go anywhere</h2><button onClick={()=>setPalette(false)} aria-label="Close command palette"><X size={18}/></button></div><input autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search workspace…" className="mt-3 w-full rounded-lg border-2 border-ink px-3 py-2"/><div className="mt-2 space-y-1">{VIEWS.filter(v=>v.toLowerCase().includes(query.toLowerCase())).map(v=><button key={v} onClick={()=>{setView(v);setPalette(false)}} className="block w-full rounded-lg px-3 py-2 text-left font-bold hover:bg-yellow">{v}</button>)}</div></div></div>}

      {/* ============ TOAST ============ */}
      {flash ? (
        <div
          key={flash}
          role="status"
          aria-live="polite"
          className="brut-sm shadow-lime animate-toast pointer-events-none fixed bottom-24 left-1/2 z-[90] max-w-[92vw] -translate-x-1/2 rounded-xl bg-yellow px-5 py-2.5 text-[14px] font-extrabold"
        >
          {flash}
        </div>
      ) : null}

      <ConfettiBurst burst={burst} />
      <ClickSparks />
      <ShortcutsOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
