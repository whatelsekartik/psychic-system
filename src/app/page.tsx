"use client";

import {
  ArrowRight,
  Check,
  Copy,
  Download,
  History,
  Trash2, LayoutDashboard, FileText, Network, MessagesSquare, Users, Clock3, ListChecks, Plus, Command, MoreHorizontal, ChevronRight, CloudOff,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import BriefColumn from "@/components/BriefColumn";
import { SelfTestPanel } from "@/components/SelfTestPanel";
import { ShortcutsOverlay } from "@/components/Shortcuts";
import {
  ConfettiBurst,
  Mascot,
  Wordmark,
  type Mood,
} from "@/components/fx";
import SourceColumn from "@/components/SourceColumn";
import DecisionDesk from "@/components/DecisionDesk";
import NegotiationStudio, { type StudioView } from "@/components/NegotiationStudio";
import { emptyNegotiation, NegotiationSchema, StageSchema, event, type Negotiation } from "@/lib/negotiation";
import { Btn, cn, type ReplyMeta, type SourceMeta } from "@/components/ui";
import { rankQuestions, commercialRisk, currentConflicts } from "@/lib/engine";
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
      brief: {points:parsed.data.points.map(p=>{
        const risk=commercialRisk(p.type,p.quote??p.text);
        return risk && p.label==="Confirmed" && p.verification!=="reviewed" ? {...p,label:"Unclear" as const,question:{text:risk.question,reason:risk.reason,priority:1},verificationNote:risk.reason} : p;
      }),conflicts:currentConflicts(parsed.data.conflicts)},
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
  const [deskIndex,setDeskIndex]=useState<number|null>(null);
  const closeDesk=useCallback(()=>setDeskIndex(null),[]);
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
      // History is available on demand, never opens over the work area.
    }
    try {
      const pref=window.localStorage.getItem("briefready.motion.v2"); if(pref==="off")setMotion(false); else if(pref==="on")setMotion(true);
    } catch {
      /* ignore */
    }
    if(location.hash.startsWith("#response="))setView("Client room");
    setHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  useEffect(()=>{
    const openReturnedReview=()=>{if(location.hash.startsWith("#response="))setView("Client room")};
    window.addEventListener("hashchange",openReturnedReview);
    return()=>window.removeEventListener("hashchange",openReturnedReview);
  },[]);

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
  useEffect(()=>{
    if(!selectedId||view!=="Brief"||tab!=="brief")return;
    const t=window.setTimeout(()=>document.getElementById("brief-point-"+selectedId)?.scrollIntoView({block:"nearest",behavior:motion?"smooth":"auto"}),90);
    return()=>window.clearTimeout(t);
  },[selectedId,view,tab,motion]);

  const openConflicts = brief.conflicts.filter((c) => !c.resolved).length;
  const confirmedCount = brief.points.filter((p) => p.label === "Confirmed").length;
  const stale = brief.points.length > 0 && rawText.trim() !== sourceSnapshot;
  const verdict = quoteVerdict(brief, stale);
  const baseline = baselines.at(-1);
  const scopeChanges = baseline ? compareScope(baseline, brief) : [];
  const mood: Mood = busy ? "busy" : brief.points.length > 0 ? "happy" : "idle";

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
          c.id === id ? { ...c, resolved: nextResolved, ...(nextResolved?{}:{resolution:undefined}) } : c,
        ),
      }));
      setNegotiation(n=>({...n,journal:[...n.journal,event(nextResolved?"Conflict reviewed":"Conflict reopened",target.summary,"decision",uid("evt"))]}));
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

  function inspectDecision(q: import("@/lib/types").RankedQuestion) {
    setDeskIndex(null);
    setHoverId(null);
    setView("Brief");
    if(q.kind==="conflict"){setTab("conflicts");setSelectedId(null);window.setTimeout(()=>document.getElementById("conflict-"+q.refId)?.scrollIntoView({block:"nearest",behavior:motion?"smooth":"auto"}),90)}
    else {setTab("brief");setSelectedId(q.refId);}
  }
  function prepareDeskReply(text:string){
    // Preserve an existing, unsent draft, but don't append to a reply that
    // was already processed. The review editor is still the submission step.
    const existing=replyText.trim();
    const processed=replies.at(-1)?.text.trim()===existing;
    let next=existing&&!processed?existing+"\n\n"+text:text;
    if(next.length>20_000){if(!window.confirm("The combined draft is too long. Replace the existing draft with these answers?"))return;next=text;}
    setReplyText(next);
    setDeskIndex(null);setView("Brief");setLeftTab("reply");
    setFlash("Answers prepared in the reply editor. Review and run the loop.");
    window.setTimeout(()=>document.getElementById("reply")?.scrollIntoView({block:"nearest",behavior:motion?"smooth":"auto"}),120);
  }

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
    setView("Brief");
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
      if(deskIndex!==null)return;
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
  }, [analyze, runReply, copyQuestions, copyBrief, runTests, helpOpen, palette, deskIndex]);

  const sections = [
    {name:"Overview",icon:LayoutDashboard},{name:"Brief",icon:FileText},{name:"Scope DNA",icon:Network},
    {name:"Negotiation",icon:MessagesSquare},{name:"Client room",icon:Users},
    {name:"Black box",icon:Clock3},{name:"Delivery",icon:ListChecks},
  ] as const;
  const subtitles:Record<StudioView,string> = {
    Overview:"A clear view of your project, what's agreed, and what needs attention.",
    Brief:"Capture the original request, inspect evidence, and close gaps.",
    "Scope DNA":"See how requirements connect before changes ripple through the project.",
    Negotiation:"Discuss trade-offs, commercial terms, and proposed changes.",
    "Client room":"Send focused questions and gather approval for a specific scope version.",
    "Black box":"The decisions, edits and versions that shaped this project.",
    Delivery:"Define measurable checks and collect the evidence needed to deliver.",
  };
  const stageIndex=StageSchema.options.indexOf(negotiation.stage);
  const goStage=(stage:typeof negotiation.stage,i:number)=>{
    setNegotiation(n=>({...n,stage,journal:[...n.journal,event("Stage selected",stage,"project",uid("evt"))]}));
    setView((["Brief","Brief","Negotiation","Client room","Delivery","Delivery","Delivery"] as StudioView[])[i]);
  };
  /* ---------------- render ---------------- */
  return (
    <div className={cn("editorial-workspace min-h-dvh bg-canvas lg:flex",!motion&&"motion-off")}>
      <aside className="studio-rail relative z-20 shrink-0 border-b rail-rule lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[222px] lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex min-w-0 items-center justify-between gap-3 px-4 py-4 lg:px-5 lg:py-7">
          <button onClick={()=>setView("Overview")} aria-label="BriefReady overview" className="group flex items-center gap-2 text-left">
            <span className="brand-mascot grid size-9 shrink-0 place-items-center overflow-visible text-white"><Mascot mood={mood} className="!size-9"/></span><span className="text-[19px]"><Wordmark/></span>
          </button>
          <button aria-label="Command palette" onClick={()=>{setPalette(true);setQuery("")}} className="rounded-md border rail-rule bg-[#292929] p-2 text-white lg:hidden"><Command size={16}/></button>
        </div>
        <div className="mx-4 mb-2 flex min-w-0 gap-1.5 lg:mx-4 lg:mb-7">
          <label className="min-w-0 flex-1"><span className="sr-only">Active project</span><select aria-label="Active project" className="w-full truncate rounded-md border rail-rule bg-[#242424] px-2.5 py-2 text-sm font-medium text-[#f5f2ea]" value={project.id} disabled={busy!==null} onChange={e=>onProject(e.target.value)}>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <button title="New project" aria-label="New project" disabled={busy!==null} onClick={onCreate} className="grid size-9 shrink-0 place-items-center rounded-md border rail-rule bg-[#292929] text-white disabled:opacity-40"><Plus size={16}/></button>
        </div>
        <nav aria-label="Workspace sections" className="workspace-nav flex gap-1 overflow-x-auto px-4 pb-3 lg:block lg:space-y-1 lg:overflow-visible lg:pb-0">
          <p className="hidden px-2 pb-2 text-[10px] font-mono uppercase tracking-[.16em] text-[#99958e] lg:block">Workspace</p>
          {sections.map(({name,icon:Icon},i)=><button key={name} aria-current={view===name?"page":undefined} onClick={()=>setView(name)} className={cn("rail-nav flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-[13px] font-medium lg:w-full",view===name?"bg-brand text-ink font-semibold":"text-[#c2bdb4] hover:bg-[#30302f] hover:text-white",i===4&&"lg:mt-4")}><Icon size={16} strokeWidth={1.7}/>{name}{view===name&&<ChevronRight className="ml-auto hidden lg:block" size={14}/>}</button>)}
        </nav>
        <div className="mt-auto hidden space-y-3 px-4 py-5 lg:block">
          <div className="border-t rail-rule pt-4">
            <button className="mb-1 flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-sm text-[#c2bdb4] hover:bg-[#30302f] hover:text-white" onClick={()=>{setPalette(true);setQuery("")}}><span className="flex items-center gap-2"><Command size={15}/> Quick actions</span><kbd className="text-[10px]">⌘ K</kbd></button>
            <button className="block w-full rounded-md px-2 py-2 text-left text-sm text-[#c2bdb4] hover:bg-[#30302f] hover:text-white" onClick={()=>setMotion(v=>!v)}>Motion <span className="float-right font-mono text-xs">{motion?"ON":"OFF"}</span></button>
            <button className="block w-full rounded-md px-2 py-2 text-left text-sm text-[#c2bdb4] hover:bg-[#30302f] hover:text-white" onClick={()=>setHelpOpen(true)}>Keyboard shortcuts <span className="float-right">?</span></button>
          </div>
          <p title="This workspace is stored in this browser; not cloud-synced." className="flex items-center gap-2 px-2 text-xs text-[#aaa59e]"><CloudOff size={14}/> Local workspace</p>
        </div>
      </aside>
      <div className="min-w-0 flex-1 px-4 pb-8 sm:px-7 lg:px-7 xl:px-9">
        <div className="mx-auto max-w-[1450px]">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line py-5 sm:py-7">
            <div className="min-w-0">
              <p className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-mute"><span>{project.name}</span><ChevronRight size={12}/><span className="text-ink">{view}</span></p>
              <h1 className="workspace-heading text-[clamp(34px,4vw,53px)] leading-none">{view==="Overview"?"Studio overview":view}<span className="text-brand">.</span></h1>
              <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-mute">{subtitles[view]}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {busy&&<span className="flex items-center gap-1.5"><span className="brand-mascot"><Mascot mood={mood} className="!size-10"/></span><span className="text-xs text-mute" role="status">{busy==="extract"?"Analyzing…":"Reading reply…"}</span></span>}
              <div role="status" className={cn("flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium",verdict.status==="Ready to quote"?"bg-green-tint text-[#33573b]":verdict.status==="Not started"?"bg-cream text-mute":"bg-yellow-tint text-[#80501f]")} title={verdict.reasons.join("; ")}><span className="size-2 rounded-full bg-current" aria-hidden/>{verdict.status}</div>
              <details className="workspace-menu relative z-30" onClick={e=>{if((e.target as HTMLElement).closest("button"))e.currentTarget.open=false}}><summary aria-label="Project actions" className="flex items-center gap-1.5 rounded-md border border-line bg-white px-3 py-2 text-xs font-medium"><MoreHorizontal size={16}/> Actions</summary><div className="absolute right-0 top-10 grid min-w-48 gap-1 rounded-lg border border-line bg-white p-2 shadow-lg"><Btn disabled={busy!==null} onClick={loadSample}>Load sample: Bakery</Btn><Btn onClick={onRename}>Rename project</Btn><Btn disabled={busy!==null} onClick={clearAll}><Trash2 size={14}/> Clear workspace</Btn><Btn onClick={()=>setMotion(v=>!v)}>Motion {motion?"on":"off"}</Btn><Btn onClick={()=>setHelpOpen(true)}>Shortcuts</Btn><Btn onClick={runTests}>Self-test</Btn></div></details>
            </div>
          </header>
          <div className="mb-5 mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-mute">
              <span className="font-mono text-[10px] uppercase tracking-[.12em]">Stage</span>
              <span className="font-semibold text-ink">{String(stageIndex+1).padStart(2,"0")} / 07 · {negotiation.stage}</span><span aria-hidden className="ml-1 flex gap-[3px]">{StageSchema.options.map((st,i)=><span key={st} className={cn("h-1 w-2.5 rounded-sm",i<=stageIndex?"bg-brand":"bg-line")}/>)}</span>
              <details className="workspace-menu relative" onClick={e=>{if((e.target as HTMLElement).closest("button"))e.currentTarget.open=false}}><summary className="rounded px-2 py-1 hover:bg-white">Change</summary><div className="absolute left-0 top-7 z-30 grid w-44 gap-1 rounded-md border border-line bg-white p-2 shadow-lg">{StageSchema.options.map((stage,i)=><button key={stage} className="rounded px-2 py-1.5 text-left text-xs hover:bg-cream" onClick={()=>goStage(stage,i)}>{i+1} · {stage}</button>)}</div></details>
            </div>
            <p className="text-[11px] text-mute" title="Analyze and Reply send text to the configured AI provider. Do not submit confidential material without permission.">{savedAt?"Saved locally":"Stored in this browser"} · {brief.points.length} requirements · {confirmedCount} confirmed · {openConflicts} open conflicts</p>
          </div>
        {stale && <p role="alert" className="rounded-lg border border-line bg-yellow px-3 py-2 text-sm font-bold">Request changed. Re-analyze before applying replies or locking a scope.</p>}
        {/* ============ ACTION BAR ============ */}
        {view==="Brief"&&<footer className="mb-4 rounded-lg border border-line bg-white">
          {scopeOpen ? (
            <section className="thin-scroll max-h-[25vh] overflow-auto border-b border-line bg-cream p-4">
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
            <section className="thin-scroll max-h-[25vh] overflow-auto border-b border-line bg-white p-4">
              <div className="flex items-center justify-between"><h2 className="font-extrabold">Client reply history</h2><button onClick={() => setHistoryOpen(false)} aria-label="Close reply history"><X size={18}/></button></div>
              {replies.length === 0 ? <p>No replies processed yet.</p> : replies.map((r, i) => <details key={r.id} className="mt-2 border-b border-line pb-2"><summary className="cursor-pointer text-sm font-bold">Reply {i+1} · {new Date(r.createdAt).toLocaleString()}</summary><p className="whitespace-pre-wrap text-sm">{r.text}</p><ul className="mt-1 text-xs">{brief.points.filter(p => p.sourceId === r.id).map(p => <li key={p.id}>• {p.text}</li>)}</ul></details>)}
            </section>
          ) : null}
          {logOpen ? (
            <div className="thin-scroll max-h-[20vh] overflow-y-auto border-b border-line bg-cream px-4 py-3 sm:px-5">
              <div className="flex items-center gap-2.5">
                <span className="brut-xs flex size-9 items-center justify-center rounded-lg bg-lilac">
                  <History size={16} strokeWidth={2.8} />
                </span>
                <h2 className="text-[19px] font-extrabold tracking-tight">Change log</h2>
                <span className="rounded-full border border-line bg-white px-2.5 py-0.5 font-mono text-[11.5px] font-bold uppercase">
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
                <p className="mt-3 rounded-xl border border-dashed border-line bg-white px-4 py-3 text-[14px] font-semibold text-mute">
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
                        <span className="rounded-md border border-line bg-pink-tint px-2 py-0.5 font-mono text-[12px] line-through decoration-2">
                          {entry.before}
                        </span>
                        <ArrowRight
                          size={15}
                          strokeWidth={3.5}
                          className="mx-1.5 inline text-blue"
                          aria-hidden
                        />
                        <span className="rounded-md border border-line bg-green-tint px-2 py-0.5 font-mono text-[12px] font-bold">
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

        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <Btn tone="white" onClick={()=>setNewPoint(true)}>+ Requirement</Btn>
            <Btn tone="ink" onClick={() => setScopeOpen(v => !v)}>Scope lock {baseline ? `v${baseline.version}` : ""}</Btn>
            <Btn onClick={() => setHistoryOpen(v => !v)}>Replies ({replies.length})</Btn>
            <Btn onClick={() => setLogOpen((v) => !v)} tone="white">
              <History size={15} strokeWidth={2.8} />
              {logOpen ? "Hide change log" : "Change log"}
              <span className="rounded-full border border-line bg-white px-1.5 py-px font-mono text-[11px] leading-tight">
                {changelog.length}
              </span>
            </Btn>
            <details className="workspace-menu relative" onClick={e=>{if((e.target as HTMLElement).closest("button"))e.currentTarget.open=false}}><summary className="flex items-center gap-1 rounded-md px-3 py-2 text-sm font-medium text-mute hover:bg-cream"><MoreHorizontal size={15}/> Export & copy</summary><div className="absolute left-0 top-10 z-30 sm:left-auto sm:right-0 grid min-w-48 gap-1 rounded-md border border-line bg-white p-2 shadow-lg">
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
            </div></details>
          </div>
        </footer>}
        {view==="Brief"&&brief.points.length>0&&<section className="evidence-ribbon mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white p-3 sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-md bg-ink text-white"><FileText size={16}/></span><div><p className="text-[10px] font-mono uppercase tracking-wider text-mute">Evidence desk</p><p className="text-sm font-semibold">{ranked.length?ranked.length+" decisions need attention":"No open decisions"}</p></div></div>
            <div className="w-[130px] shrink-0">
              <div className="flex h-2 overflow-hidden rounded-sm bg-cream" aria-label={`${confirmedCount} confirmed of ${brief.points.length} requirements`}>
              {([{label:"Confirmed",color:"bg-[#729477]"},{label:"Unclear",color:"bg-[#eeb273]"},{label:"Missing",color:"bg-[#c67767]"}] as const).map(({label,color})=><div key={label} className={cn("evidence-segment",color)} style={{width:`${brief.points.filter(p=>p.label===label).length/brief.points.length*100}%`}} title={label}/>)}
              </div><p className="mt-1 text-[10px] text-mute">{confirmedCount} of {brief.points.length} source items confirmed</p>
            </div>
          </div>
          <Btn tone="blue" disabled={!ranked.length||busy!==null||stale} onClick={()=>setDeskIndex(0)}>{ranked.length?"Review next decision":"All decisions reviewed"} <ArrowRight size={15}/></Btn>
        </section>}
        {/* ============ WORKSPACE ============ */}
        {view==="Brief"?<main className="editorial-section grid min-w-0 grid-cols-1 items-start gap-4 min-[1180px]:grid-cols-[minmax(0,0.95fr)_minmax(0,1.12fr)] min-[1180px]:gap-5">
          <SourceColumn
            leftTab={leftTab}
            setLeftTab={setLeftTab}
            rawText={rawText}
            setRawText={setRawText}
            replyText={replyText}
            setReplyText={setReplyText}
            brief={brief}
            stale={stale}
            activePointId={activePointId}
            onHoverPoint={setHoverId}
            onSelectPoint={(id) => {setTab("brief");setHoverId(null);setSelectedId(id)}}
            onAnalyze={() => void analyze()}
            onRunReply={() => void runReply()}
            onSuggestReply={(text) => {
              setReplyText(text);
              setFlash("💬 Demo reply pasted — run the loop.");
            }}
            busy={busy}
            sourceMeta={sourceMeta}
            replyMeta={replyMeta}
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
        </main>:<main className="editorial-section min-w-0 min-h-[55vh]"><NegotiationStudio view={view} project={project.name} brief={brief} data={negotiation} setData={setNegotiation} baselines={baselines} source={sourceSnapshot} ranked={ranked} changelog={changelog} onView={setView} onFocus={i=>setDeskIndex(i)} onSample={loadSample} busy={busy!==null} onInspect={id=>{setHoverId(null);setSelectedId(id);setTab("brief");setView("Brief")}} onLock={lockScope} onAddPoint={text=>addManualPoint(text)} onReply={text=>{setReplyText(text);setLeftTab("reply");setView("Brief")}} stale={stale} notify={setFlash}/></main>}

        <footer className="mt-8 flex flex-wrap justify-between gap-2 border-t border-line py-4 text-[11px] text-mute"><span>Project data lives in this browser. AI calls use the configured provider; share only authorized material.</span><button onClick={()=>setMotion(v=>!v)} className="underline underline-offset-4 lg:hidden">Motion {motion?"on":"off"}</button></footer>
      </div></div>
      {deskIndex!==null&&<DecisionDesk key={deskIndex} brief={brief} ranked={ranked} initialIndex={deskIndex} onClose={closeDesk} onInspect={inspectDecision} onPrepareReply={prepareDeskReply} onCopyAll={copyQuestions}/>}
      {newPoint&&<div role="dialog" aria-modal="true" aria-label="Add requirement" className="fixed inset-0 z-[100] grid place-items-center bg-black/40 p-4"><section className="brut w-full max-w-md rounded-xl bg-white p-5"><h2 className="text-xl font-extrabold">Propose a scope item</h2><p className="text-xs text-mute">This starts as unclear until reviewed. It does not change a locked baseline.</p><select className="my-3 w-full rounded-lg border border-line p-2" value={manualType} onChange={e=>setManualType(PointTypeSchema.parse(e.target.value))}>{PointTypeSchema.options.map(t=><option key={t}>{t}</option>)}</select><textarea autoFocus className="w-full rounded-lg border border-line p-3" rows={4} value={manualText} onChange={e=>setManualText(e.target.value)} placeholder="What would be added or changed?"/><div className="mt-3 flex justify-end gap-2"><Btn onClick={()=>setNewPoint(false)}>Cancel</Btn><Btn tone="green" disabled={!manualText.trim()} onClick={()=>addManualPoint(manualText,manualType)}>Add proposal</Btn></div></section></div>}
      {palette&&<div role="dialog" aria-modal="true" aria-label="Command palette" className="fixed inset-0 z-[100] grid place-items-start bg-black/40 p-4 pt-[15vh]" onClick={()=>setPalette(false)}><div className="brut w-full max-w-lg mx-auto rounded-xl bg-white p-4" onClick={e=>e.stopPropagation()}><div className="flex items-center justify-between"><h2 className="font-extrabold">Go anywhere</h2><button onClick={()=>setPalette(false)} aria-label="Close command palette"><X size={18}/></button></div><input autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search workspace…" className="mt-3 w-full rounded-lg border border-line px-3 py-2"/><div className="mt-2 space-y-1">{VIEWS.filter(v=>v.toLowerCase().includes(query.toLowerCase())).map(v=><button key={v} onClick={()=>{setView(v);setPalette(false)}} className="block w-full rounded-lg px-3 py-2 text-left font-bold hover:bg-yellow">{v}</button>)}</div></div></div>}

      {/* ============ TOAST ============ */}
      {flash ? (
        <div
          key={flash}
          role="status"
          aria-live="polite"
          className="brut-sm shadow-lime animate-toast pointer-events-none fixed bottom-6 left-1/2 z-[90] max-w-[92vw] -translate-x-1/2 rounded-xl bg-yellow px-5 py-2.5 text-[14px] font-extrabold"
        >
          {flash}
        </div>
      ) : null}

      <ConfettiBurst burst={burst} />

      <ShortcutsOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
