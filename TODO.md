# TODO

Outstanding tasks for the Cherrytree platform.

---

## Manual cleanup and next deploy (do once)

- [ ] **Removed functions:** on dev, `npm run deploy:dev` asks to delete `submitSurvey`, `generatePreviewPDF`, `createOrganizationInvitation` and `removeOrganizationMember` — confirm. On prod, the workflow's `--force` deletes them (and `deleteAccount` and the unused Firestore indexes) automatically.
- [ ] Delete the `MAKE_WEBHOOK_URL` secret on dev and prod: `firebase functions:secrets:destroy MAKE_WEBHOOK_URL --project <id>`.
- [ ] Clerk webhook endpoints (dev and prod): unsubscribe `organization.created`, `organizationMembership.created` and `organizationMembership.deleted`; only `user.*` events are handled.
- [ ] Delete the unused Google Maps key: GitHub secrets `DEV_GOOGLE_MAPS_API_KEY` / `PROD_GOOGLE_MAPS_API_KEY` and the key itself in Google Cloud.
- [ ] Prod project documents still carry the removed `onboardingCompleted` field: delete it before the agent service ships to prod (its models reject unknown fields). Dev is done.
- [ ] Delete the existing project documents on dev and prod: they predate `members` (old `admin`/`collaborators`/survey shape), so the rules deny them and the schema rejects them.
- [x] Local files (git-ignored): delete `apps/functions/.env` (only a stale comment); remove the `VITE_GOOGLE_MAPS_API_KEY` lines from `apps/web/.env.dev` and `apps/web/.env.production`.

### Not yet smoke-tested on dev

- [ ] Signed-out visit to a protected route on a real session (`ProtectedRoute` → `RedirectToSignIn`, Clerk 6)

---

## Before Launch

### Remove the skip-payment flag

- [ ] `SKIP_PAYMENT` makes checkout create the project without Stripe, for testing on dev. Delete the flag (`apps/functions/src/config.ts`, both `apps/functions/.env.*` files), its branch at the top of `createCheckoutSession` (`apps/functions/src/stripe.ts`) and its test, then redeploy functions.

### Dev-only test shortcuts

- [ ] The interview's **Skip to the end** and **Reset** buttons (`DevTools.tsx`) are for testing on localhost and dev only. They show only in dev builds (`env.devTools`), and their agent endpoints return 404 unless `DEV_TOOLS=true` (set only in `apps/agent/.env.cherrytree-cofounder-agree-dev`). Keep `DEV_TOOLS` out of the prod agent settings.
- [ ] **Use latest interview** button (ad hoc, for writing the interview content): moves a project's interview onto the edited `interview.json`, keeping its answers. Dev and local only, behind the same `DEV_TOOLS` / `env.devTools` gates. Delete when the content is done: `apps/agent/src/cherrytree_agent/devtools/`, its `/advisor/upgrade` route in `main.py`, `upgradeInterview` in `apps/web/src/lib/agent.ts` and its button in `DevTools.tsx`.

### Stripe go-live (prod is on test mode today)

The canonical account is "Cherrytree Technologies, LLC" (`acct_1Si69sEbFwh64Boe`). Its **test-mode** endpoint `cherrytree-prod-dev` points at prod's `stripeWebhook`, so every test-card purchase on dev also creates a project + Clerk org in prod. To go live:

1. Live mode → Developers → Webhooks → add an endpoint for prod's `stripeWebhook` with `checkout.session.completed`
2. `firebase functions:secrets:set STRIPE_SECRET_KEY --project cherrytree-cofounder-agreement` (`sk_live_…`)
3. `firebase functions:secrets:set STRIPE_WEBHOOK_SECRET --project cherrytree-cofounder-agreement` (that endpoint's `whsec_…`)
4. Fill the live price ids in `apps/functions/.env.cherrytree-cofounder-agreement` (Stripe → Product catalog)
5. Disable the test-mode `cherrytree-prod-dev` endpoint
6. Merge to `master` → the prod workflow redeploys functions

Optional: a `livemode`-mismatch guard in `stripeWebhook` so a test event can never reach a live-mode deployment (and vice versa). Consider deleting the unused account "Cherrytree, LLC" (`acct_1UHlbcH5jV6VeEcj`) and its sandbox.

### Lock down prod deployments

Anyone with Firebase CLI auth can run `firebase deploy --project cherrytree-cofounder-agreement` and bypass CI. The `deploy:prod` npm scripts were removed as a deterrent, but the access remains:

1. Replace the service-account JSON keys in the `FIREBASE_SERVICE_ACCOUNT_PROD` / `_DEV` GitHub secrets with Workload Identity Federation: a workload identity pool and provider limited to this repo (and `master` for prod), `google-github-actions/auth` in the deploy workflows, then delete the keys in IAM and the GitHub secrets. The hosting step (`FirebaseExtended/action-hosting-deploy`) takes a key, so deploy hosting with `firebase deploy --only hosting` instead.
2. Google Cloud Console → IAM (prod project) → remove `Firebase Hosting Admin` and `Cloud Functions Admin` from personal accounts
3. Personal accounts keep full access to dev

### Prerender the marketing pages

Crawlers and link-preview bots that don't run JavaScript see `index.html`'s defaults (title, description, canonical, og:*) on every route; `usePageMeta` only fixes them for browsers. Prerender the public routes (`/`, `/pricing`, `/about`, `/contact`, `/privacy`, `/terms`) to static HTML at build time so each serves its own meta tags and content.

---

## Hardening (few users today — deferred)

- [ ] **Langfuse keys expire 2027-11-09** (`cherrytree-dev` project: `cherrytree-local` in the keychain, `cherrytree-dev-run` in dev Secret Manager; `claude-mcp` has no expiry). Create new ones before then and replace them in the same places.

- `sendContactMessage` is unauthenticated and un-rate-limited (App Check only). Add rate limiting before marketing pushes traffic at it.
- Dependency advisories left open on purpose (both `npm audit --audit-level=high` gates pass):
  - `@grpc/grpc-js` is forced to 1.14.6 by the root `overrides`: `@firebase/firestore` pins `~1.9`, which has two high server-side advisories (GHSA-m9gg-hp2v-232j, GHSA-f596-whhp-79r4) that don't affect a client. Only Node-side Firestore (the rules tests) loads it. **Remove the override once Firebase moves its pin past 1.13.5.**
  - `uuid@9` under `firebase-admin → @google-cloud/storage@8 → gaxios@6` (functions) — Cloud Storage is unused; not fixable without overriding a transitive pin.
- Major upgrades deferred (follow each migration guide; one per commit):
  - Web: `@sentry/react` 10 → 11, `@testing-library/jest-dom` 6 → 7.
  - Functions: `stripe` 19 → 23 (changes the pinned API version: re-test checkout and the webhook on dev, check the Stripe dashboard webhook version), `@clerk/backend` 2 → 3, `resend` 4 → 6, `svix` 1 → 2.
- Web bundle: the agent product (`/projects/:projectId`) is its own lazy chunk, but the main chunk is still over Vite's 500 kB warning (Firebase, Clerk, Sentry and every eagerly imported page). Split it further if load time matters.

---

## Agent product

### Content to write (sample data until then)

Each file already has small, made-up sample data in its real format, so everything runs and is tested end to end. Replace the samples with real content. Where each file lives and its format: `apps/agent/README.md` → Tuning the agents.

- [ ] **Interview:** `content/interview.json` has all 8 phases. Review the wording.
- [ ] **Keep existing interviews on the latest `interview.json`** (before launch): when the template changes, update every project's copy of it, keeping the answers recorded so far. Record the version each project's copy is on (like the draft's `templateVersion`). Needs: a stable `id` per item in `interview.json`, so a reworded item keeps its answer (matching on wording loses it); a server-side update run on deploy; and a decision on interviews that have ended or already have a draft. Replaces the ad hoc **Use latest interview** dev button.
- [ ] **Advisor system prompt:** `prompts/advisor.md` (its Response format section documents the checklist updates). Being reviewed; check the tone and wording.
- [ ] **RAG content and store:** `content/rag_seed.json`. Sample: 5 chunks. Choose the vector store; it loads the same chunks.
- [ ] **Agreement template:** `content/agreement-template.md`. Sample: a short generic two-founder agreement, 14 sections.
- [ ] **Drafting and Review system prompts:** `prompts/drafting.md`, `prompts/review.md`, `prompts/editing.md`, Claude's drafts; review the instructions and tone.
- [ ] **Disclaimer wording** (not a law firm / not legal advice / recommend attorney review) at session start, on every draft and at finalize. Sample: `DISCLAIMER` in `apps/web/src/constants/project.ts` (footer of every project screen). Other sample copy: `constants/advisor.ts` (end-of-interview text, error messages) and `constants/draft.ts` (draft status screen).
- [ ] **Legal reviewer** for the template and disclaimers. Until then all legal text is unreviewed.
- [ ] **State-specific rules** (non-compete by state, LLC vs C-corp language). Parking lot; where they load is not designed yet.

- [ ] **Agent service deploy (Phase 7):** in prod (where the `agent-service` account and its two project roles exist), `draftDocument`'s Cloud Run invoker binding for `agent-service` (its first deploy failed to set it and the next skipped it as unchanged; a deploy that changes the function sets it), the Drafting job setup (`apps/agent/README.md` → Drafting job: queue, `cloud-tasks` account, grants, `ANTHROPIC_API_KEY` and Langfuse secrets from a prod Langfuse project) and `apps/agent/.env.cherrytree-cofounder-agreement`; a CI deploy of the service (dev deploys with `npm run deploy:agent:dev`); `VITE_AGENT_URL` (the prod Cloud Run URL) in the `deploy-prod` workflow, and that URL in the hosting CSP `connect-src` in `firebase.json`.
- [ ] Dashboard card progress is fixed at 0% (`PROJECT_PROGRESS_PERCENT`, `apps/web/src/pages/DashboardPage.tsx`). Derive it from the agent conversation.
- [ ] Pro upgrade entry point in the agent UI: a Starter → Pro upgrade with the Pro waitlist form (`ProWaitlistForm`, today only in `PaymentModal`).
- [ ] **Status while the Advisor is slow:** the bottom box shows only dots until the answer starts, and a reply that hears nothing for 20 seconds fails with "Something went wrong" (`STREAM_IDLE_MS` in `apps/web/src/lib/agent.ts`). Show a short status line after about 5 seconds of dots (e.g. "Still working on it…"), so the wait doesn't feel like silence. Copy goes in `constants/advisor.ts`.
- [ ] Marketing copy still describes the survey, the equity calculator and inviting cofounders as collaborators (`PricingPage`, `constants/pricing.ts`). Rewrite for the agent product.

### Evals

Each eval replays real interviews (from Langfuse traces) and settles one decision. None exists yet.

- [ ] **Tool result clearing: cost with and without it.** The Advisor clears old tool results once a request passes 200k input tokens, keeping the last 10 tool uses and clearing at least 50k (`advisor/config.py`). Each clearing is a `clear_tool_results` step under `call_model` in Langfuse, each compaction a `compact` step. Replay long interviews with clearing off, and at other thresholds, and compare the total cost (cache reads and the cache rewrite after each clearing) and the answers. Decide: keep clearing or turn it off; if kept, retune (re-run searches mean clear later or keep more; costly rewrites mean clear more at once).
- [ ] **Advisor effort: medium vs low.** Thinking takes most of the wait before the first highlight (about 6.5s of 7.5s in a measured turn). Compare answer quality and the wait at `effort="low"` (`advisor/config.py`). Decide: switch to low if quality holds.

### Build only if testing shows a need

The model handles each of these today. Build one only when Langfuse traces, evals or tests show it failing.

- [ ] **Contradictions between answers:** the Advisor catches them from its prompt and the checklist answers in its input. If traces show misses, add a prompt rule first, a separate check only if that fails.
- [ ] **Date arithmetic** (vesting cliffs, filing windows): the model works dates out itself. If traces show wrong dates, add a small deterministic date tool.
- [ ] **Web search filtering failures:** web search runs code that Opus writes to filter the results, and that code sometimes fails, leaving it with little to go on. Each failure is a `web_search` step at level WARNING in Langfuse (filter observations by name and level). If they are frequent, set `"allowed_callers": ["direct"]` on the tool in `tools/registry.py`: full results, no code step, more tokens.
- [ ] **Equity split totals:** the model is relied on to notice a split that doesn't add up to 100%. If one slips through, store the split as numbers in the checklist answer and validate it in `advisor/working_state.py`, so a bad total makes the model write the response again like any other `MessageError`.
- [ ] **Draft job stuck after a crash on its last attempt:** if the Cloud Run instance dies (e.g. out of memory) during the last of the 3 attempts, nothing marks the job `failed`, so the status screen keeps spinning with no retry. Rare (needs three failed attempts); the Phase 7 alert on `draft_job_failed` logs covers the attempts before it. Fix if it shows up: record when the job last changed status and let a start after the dispatch deadline take over.

---

## High Priority

### BigQuery Integration

Set up Firestore to BigQuery export for analytics and reporting.

```bash
firebase ext:install firebase/firestore-bigquery-export --project=cherrytree-cofounder-agreement
```

This enables analytics dashboards, complex queries across projects, historical analysis and joins with other data sources.

---

## Future Enhancements

### Analytics Dashboard

Once BigQuery is set up: projects created per week/month, conversion (started → finalized), average completion time, plan breakdown, geography.

### E2E tests

Unit tests cover web, shared, functions and rules. Still missing: browser E2E for the critical flows (purchase, agent session, finalize).

### Performance Monitoring

- Set up Firebase Performance Monitoring
- Monitor Cloud Function cold start times

---

## Completed

- [x] TypeScript refactor (Sept 2026): Vite 8 + npm workspaces, shared package, functions bundled with esbuild, App Check enforced with limited-use tokens, Clerk → Firebase session exchange, Firestore rules tests, `@clerk/react` 6, `firebase-functions` 7 / `firebase-admin` 14, security audit fixes in both lockfiles, CI runs the full check
- [x] React 19.2.1 security update (CVE-2025-55182)
- [x] Firebase hosting and functions deployed to dev and prod
- [x] Clerk authentication integration
- [x] Stripe payment integration (test mode)
- [x] Firebase secrets configured for both environments
- [x] Webhook configuration for Clerk and Stripe
