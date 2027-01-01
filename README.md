# BriefReady

Turn a messy client request into an evidence-linked brief, clarify open questions, and keep track of the scope before quoting.

## Run

Node.js 24 and npm:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. No database or model API key is required. To use an optional server-side model, copy `.env.example` to `.env.local` and configure a Groq, OpenAI or Gemini key. Groq is preferred when set. On Vercel, use the server-only environment variable `Groq_api_key` (the existing deployment spelling) or `GROQ_API_KEY`. The default model is `openai/gpt-oss-20b`; optionally set `GROQ_MODEL` to another supported JSON-capable Groq model. Redeploy after changing environment variables. GPT-OSS uses strict structured outputs with one JSON-mode retry on schema/request rejection. Groq failures fall back to deterministic processing rather than sending the same client text to another model vendor. The UI reports sanitized failure details (authentication, permissions, model, rate limit, timeout or request format) without exposing provider response bodies or credentials. Never expose these keys to the browser. Deploy to Vercel as a standard Next.js app; `/api/health` confirms availability without a database.

## Workflow

1. Paste the request, analyze, then inspect the extracted source quotes and unresolved questions.
2. Paste each reply separately. The reply loop matches concrete answers conservatively and records changes. Prior replies remain in the reply history.
3. Review edits and potential scope revisions. A found quote is evidence of wording, not independent validation of the client's intent. Operator confirmations are visibly distinct.
4. Open **Scope lock**. The readiness gate checks core requirements and unresolved conflicts rather than a completion percentage. Save versions once ready, compare later changes, and export scope history or a proposal draft.
5. Review and obtain actual client approval separately. A local baseline is not a signature, legal document or confirmed price.

## Limitations and privacy

The workspace is stored in browser localStorage, not synchronized or backed up. Export scope history before clearing it. Client text is sent to the server on analysis and reply, and to the configured AI provider if applicable; no provider is called in heuristic-only mode. The heuristic fallback is intentionally limited, and a quote match is not semantic entailment. Confirm ambiguity with the client. No public client response links or multi-device accounts yet.

The API has a best-effort per-instance throttle; configure platform/WAF rate limiting and provider spend caps before exposing paid endpoints publicly. Never submit sensitive client material without authorization.

## Checks

```sh
npm test
npm run lint
npm run typecheck
npm run build
```

CI runs tests, lint and build without DATABASE_URL or AI keys. The test suite covers original deterministic engine behavior, quote polarity, unresolved budgets, reply revisions, readiness, source IDs, scope baselines and basic request guarding.

## Project negotiation workspace

- **Overview:** switch between multiple browser-local projects, see quote risks, and navigate with the command palette (Cmd/Ctrl+K).
- **Scope DNA:** draggable evidence-linked requirement graph. Dotted edges are heuristic relationship suggestions; solid edges are operator-confirmed dependencies. Change impact traverses only confirmed dependencies.
- **Negotiation:** simulated client/developer objections and editable change orders. Approving an order records a local decision, then you may explicitly propose it in the brief; it never silently modifies the locked scope. Effort, price and timing are manual inputs.
- **Client room:** generate a clarification or locked-version review. Share a small URL fragment or a JSON packet. The recipient answers one question at a time and returns a JSON response. Import it in the original project, then review the actual answer text. This supports cross-device exchange without a database, not automatic delivery, live synchronization, authenticated identity or legal signature. Links and files contain readable project information; share only with authorized recipients. No server stores the packet.
- **Black box:** append-only local events, scope versions, replay/diff and downloadable project/audit records. Browser storage can be changed/deleted, so this is not a tamper-proof audit log.
- **Delivery:** editable acceptance criteria, manual evidence notes and pass/fail decisions. Recording delivery requires a locked version, returned approval, no draft/review change orders, no unresolved scope changes, and evidence for every passed item. When a new version is locked, criteria are reset to pending for re-verification.

Animations default on with a persistent toggle and reduced-motion support. The original source/brief experience remains under **Brief**.

## Editorial workspace

The sidebar keeps project navigation in one place. Each section uses normal page scrolling, the quote-readiness summary stays compact, and brief exports/history are available on demand. Motion defaults on (subtle reveals, evidence highlights, feedback) with a preserved toggle and reduced-motion support.

- Quote readiness distinguishes evidence from commercial agreement: approximate budgets, flexible deadlines and unbounded revisions require a specific decision. Visual minimalism alone never implies a one-page constraint. Explicit page-count trade-offs retain both source quotes.
- Reply extraction can address the specific conflict ID. A decision is recorded only with a decisive, verbatim, topic-related client quote; ambiguous replies remain open. The decision shows its source and is added to the brief. Manual reopen/resolve decisions remain explicit local records.
- Scope DNA groups deliverables, implementation, and commercial terms; links stay suggestions until confirmed. Argument Lab uses contextual, non-invented discussion prompts. It does not estimate costs or deadlines.
- Client Room return links encode a response in the URL fragment. Opening or pasting one prefills the original workspace's review import; import is explicit and validated against the original packet. For large responses use a file. There is no live server sync, authenticated signature, or automatic send. Links/packets are readable, so share privately.
- Existing project storage is compatible; unsupported legacy auto-generated open visual-style conflicts are removed from the working draft while resolved history and locked baselines remain intact. Previously auto-confirmed commercial risks are reopened for review. Export important records before clearing browser data.

The studio cover and navigation use a stronger near-black/persimmon identity; working documents remain warm paper. The original pointer-responsive mascot, hovering letter-wave, page reveals and feedback animations are present without the previous full-screen ticker, distracting background stickers or hard-shadow stacks.

### Decision desk and evidence reader

The studio home shows a real inbox of outstanding questions; the first project offers a guided sample. Open **Review next** to focus on one decision at a time with its original quote(s), priority and reason. Draft actual client answers and explicitly prepare them in the existing Reply editor before running the AI loop; drafts do not confirm requirements, send messages or transmit automatically. Keyboard focus remains within the desk, and unprepared drafts prompt before discarding.

After analysis, the source editor collapses to a compact summary while the full linked evidence remains visible. Select a highlighted quote to locate the exact requirement card, or reopen Edit source. Changed requests still require reanalysis. The evidence strip counts confirmed, unclear and missing source items; it is not an assertion of quote readiness.

### Studio menu and source document

The previous permanent rail is replaced by the native-dialog, split-panel editorial menu adapted from Algoground's navigation language. The compact top bar holds the project switcher, command palette and menu; large destinations and animated feature cards reveal the full workspace only on demand. The menu supports Escape, focus containment, mobile stacking and the existing motion preference.

Brief review uses one cohesive two-column case file, with a single toolbar and evidence summary. The source is presented as an annotated original document rather than stacked notices. Provider status stays visible: local mode explicitly states that the key is absent, and fallback details remain expandable. Enable the same server-only Vercel key in Preview if previews should use Groq. Reply highlights only refer to the last processed reply, not an unsent draft; stale original evidence is hidden until reanalysis.
