# RecoverIQ — Discussion Notes (innovation, OSS plan, honest scope & decisions)

_Working notes from team discussion, consolidated here so nothing lives only in chat. Submission-facing documents remain `SUBMISSION_ABSTRACT.md` and `ARCHITECTURE_AND_WIREFRAMES.md`._

## 1. Innovation position (honest)

Bundling CRM + dialer + dashboard is **not** innovation — incumbents (Credgenics, FinnOne Neo, DPDzero, Dista) already sell those modules, some with outbound voice AI. RecoverIQ's defensible core is one loop, not a feature list:

> **Signal → explainable decision → human-approved action → verified payment → learn.**

### The consolidated addition: Samadhan Desk

One hero addition (not nine features), built around a single new object — the **Resolution Plan**:

1. **Listen** — borrower voice note (WhatsApp) transcribed in Hindi/dialect; intent extracted (reason, amount, date).
2. **Understand** — consent-based context chips (salary-credit day, seasonal income) attached to the plan.
3. **Propose one plan** — amount + date + channel + reason codes + dignity/compliance checklist (grievance number included, no threatening language), rendered three ways from the same object: borrower (simple Hindi), manager (reason codes), regulator (audit packet).
4. **Approve** — agent/manager one-tap approval (human-in-loop); approval creates the existing PTP + payment-link flow.
5. **Verify** — payment settles only via signed webhook; voice → plan → approval → payment is one audit chain.
6. **Learn** — manager War-Room aggregates approved plans into a forecast (cure/cost impact); outcomes tune the versioned rules (manager-reviewed, never silent auto-apply).

Collapsed into it (not separate features): voice loop, cashflow-aware timing, dignity scorer, triple-audience explainability, simulator. **Explicitly future-scope only:** real Account Aggregator integration, ML bandit for nudge timing, OR-Tools routing, offline CBDC/UPI intent — labelled as roadmap, not demoed as built.

Why this stands out: incumbents push outbound AI calls and sell enterprise legal workflows. Samadhan is **borrower-initiated, dialect-first, human-approved, and explainable to all three audiences** — sized for district NBFC-MFIs in UP, not large-bank cores.

## 2. Open-source plan (organizer 60% guidance)

Principle: **borrow the machine room, keep the brain and face ours.**

- **Ours (the ~40% core):** matching/scoring logic in `prototype/src/core.js` (+tests), seed generator, domain screens/workflows, sentiment lexicon, docs. Already written and committed.
- **Borrowed (up to ~60%):** commodity infrastructure only — UI primitives/icons/charts, CSV/forms libraries, backend framework + ORM + DB/auth services, job queues, payment/messaging SDKs, routing/maps. Installed as dependencies or small vendored MIT components, each recorded in `docs/THIRD_PARTY_NOTICES.md` in the same commit as adoption.
- **Timing:** freeze before submission (only zero-risk swaps such as icons/CSV parser if approved); the backend stack is built during the hackathon sprint with mentors — matching the "code authored during the hackathon" rule and weekly-commit expectations.
- **Guardrails:** MIT/Apache-2.0/BSD only (no GPL-family in the product core); never paste a whole app template and rebrand it; get the 60% guidance in writing (screenshot) and quote it in the README; judges should be able to see our authored core vs borrowed plumbing at a glance.

Concrete adoption list with licenses: see `THIRD_PARTY_NOTICES.md`.

## 3. Honest scope — what is real vs simulated (prototype today)

| Area | Real today | Simulated / demo-only |
|---|---|---|
| Scoring, dedup ingest, allocation, channel routing | ✅ Real logic, 13 unit tests | — |
| RBI quiet-hours + frequency caps | ✅ Enforced in code (scheduler logic) | Delivery itself simulated (below) |
| Payments | ✅ Verify→confirm→idempotency logic | ❌ No Razorpay: fake checkout page, internally-signed demo webhook (FNV hash, secret in code — forgeable in devtools by design of a demo; production = server-side HMAC) |
| WhatsApp/SMS/email | ✅ Cap/quiet-hour checks real | ❌ Nothing sent; log says "simulated delivery" |
| Backend / DB / auth | ✅ Local store + offline outbox + conflict handling real | ❌ No server/network (zero `fetch` calls); role tabs are personas, not logins; RBAC/masking UI-level; single-browser `localStorage` only |
| Voice notes | ✅ Browser SpeechRecognition (hi-IN) where supported | ❌ No production Indic-STT provider; Firefox → typed fallback |
| GPS check-in | ✅ Tries real device geolocation | ⚠️ Permission denied → mock coords near city centre, flagged `source:"mock"` |
| Sentiment | ✅ Transparent keyword lexicon | ❌ Not an ML model |
| PTP escalation | ✅ Detection logic real | ⚠️ Runs on app load (hydration), not a server cron |
| Cost-per-recovery | ✅ Computed from data | ⚠️ Agent cost input is a stated demo assumption (₹6,000/agent) |
| Data | — | ❌ Synthetic 150-account portfolio (labelled); no real borrowers |

Judge phrasing: *"Every business rule runs end-to-end; external rails (Razorpay live, WhatsApp API, LMS integration, multi-device backend) are simulated behind production-shaped interfaces because they need lender/gateway credentials unavailable in a hackathon. Production swaps them in without changing the core logic."* The UI labels simulations as such (footer, buttons) — no deception.

## 4. Current status vs the 60% budget

- **Done (ours):** docs (abstract, architecture, this file), working prototype (agent/manager/executive), tested core logic, seed data, GitHub repo with commit trail.
- **Borrowed so far:** only frameworks as dependencies (React/Vite, fonts) — i.e. almost none of the 60% budget used.
- **Remaining big work is mostly borrowable plumbing** (backend, auth, DB, payment/messaging connections) — planned for the sprint, per §2 timing.

## 5. Hack UP source reconciliation (checked 16 Dec 2026)

Three public sources disagreed; decisions taken:

| Source | Reality | Decision |
|---|---|---|
| `riwacreatives.in` | Studio site (founder Ranjan Kumar); **no hackathon dates/tracks/prizes published** | Never cite it for hackathon facts |
| `hackup-x-riwa.vercel.app` (event site) | 5 tracks incl. *Open Innovation & Public Infrastructure*; 6 regional hubs; ₹45k prizes; Lucknow/Noida finale | Use its track/hub language in deck & demo (judges are Riwa) |
| Unstop #1817499 (submission platform) | Stage rules: abstract → PPT+live demo → offline finale; judging weights; "code authored during hackathon, OSS cited in README" | Submit here; quote its rules |

Locked choices: track named both ways ("Open Innovation & Public Infrastructure (Next-Gen Fintech)"), deadline treated as **30 Dec** (safe side), demo cities aligned to the 6 hubs (add Noida), prizes never quoted (figures differ per source), venue-agnostic finale materials.

## 6. Audience clarification

RecoverIQ is operated by the **lender side** (field agents, L2/L1 managers, executives). Borrowers receive nudges/payment links and their voice notes are captured by agents — there is no borrower login in the MVP. (The companion GoldenHour solution follows the same pattern: dispatch/crew/hospital operate it; families only receive destination+ETA SMS.)

## 7. Decision log

- ✅ Freeze feature-building before submission; backend built during the sprint (originality + weekly-commit expectations; hosting cost/complexity not worth it pre-submission — static frontend deploy is free, backend later can share one free-tier project, but cold-start/complexity risk outweighs benefit now)
- ✅ Samadhan Desk adopted as the single headline innovation (pending team sign-off on name)
- ✅ OSS adoption list + notices file created (this commit); concrete swaps timed to sprint
- ✅ Video: not required for Stage-1 abstract; mandatory only on final submission (2–3 min) — record after sprint build, using the demo script in `SOLUTION_PLAN.md` §10
- ⏳ Open: deploy static frontend for live link; team details in abstract/README placeholders; get organizer 60% guidance in writing
