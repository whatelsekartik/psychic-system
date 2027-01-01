# BriefReady

Turn a messy client request into an evidence-linked brief, clarify open questions, and keep track of the scope before quoting.

## Run

Node.js 24 and npm:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. No database or model API key is required. To use an optional server-side model, copy `.env.example` to `.env.local` and configure an OpenAI or Gemini key. Never expose these keys to the browser. Deploy to Vercel as a standard Next.js app; `/api/health` confirms availability without a database.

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
