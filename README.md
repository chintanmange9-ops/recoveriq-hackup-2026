# RecoverIQ — AI-Powered Debt Collections for Banks & NBFCs

**Hack UP 2026 · Track: Open Innovation & Public Infrastructure (Next-Gen Fintech)**
**Selected PS (Open Innovation):** AI-Powered Debt Collections Platform for Banks and NBFCs

> *One case. One trail. Full visibility.*

RecoverIQ turns a lender's overdue-account dump into a ranked, routed, fully audited recovery queue — explainable risk scoring, pin-code allocation, offline-first field agents, borrower voice notes in their own words, digital self-cure via secure payment links, and payments that only count when the gateway webhook confirms.

![RecoverIQ hero](docs/screenshots/hero.png)

## The demo (3 minutes)

1. **Manager → Intake:** upload a CSV (download the in-app sample — it contains a duplicate row). System dedups to one case per account and reports added/updated/skipped.
2. **Score + route:** every case carries a 0–100 score with printed reason codes. Low-risk → digital self-cure; high-risk → auto-assigned to the senior agent covering that pin code.
3. **Agent (Field view):** open a case → 🎤 record the borrower's statement (Hindi-first speech-to-text) or type it → toggle **Offline** in the header, log a visit/promise (it queues), toggle back **Online** to sync.
4. **Borrower pays:** create a payment link from any case → the simulated Razorpay test page → pay → receipt appears; replay the webhook to see idempotency ignore it. A *failed* payment leaves the case unpaid — by design.
5. **Executive:** collection-rate ring, ageing, cost per ₹100 recovered, city/state **repayment-sentiment map**, computed leaderboard, and the live audit trail all move from the same records.

![Executive dashboard](docs/screenshots/executive.png)

## Run locally

```bash
cd prototype
npm install
npm run dev        # http://localhost:5173
npm test           # 13 unit tests on the core logic (node --test)
npm run build      # production bundle in prototype/dist
```

No API keys needed. State persists in `localStorage`; use **Reset demo** (top-right) to restore the seeded portfolio.

## What's inside

| Path | What |
|---|---|
| `prototype/src/core.js` | Pure, tested business logic: dedup ingest, explainable scorecard, channel routing, allocation, RBI contact-window (08:00–19:00 IST) + frequency caps, webhook signature/idempotency, sentiment, metrics |
| `prototype/src/store.js` | Simulated API layer: shared case record, offline outbox + sync/conflict handling, audit log, simulated gateway |
| `prototype/src/seed.js` | Synthetic 150-account portfolio across 6 UP hub cities (labelled demo data) |
| `prototype/src/components/` | Agent worklist, Case 360 drawer (voice/GPS/outcomes), Manager console (intake, allocation, escalations), Executive bento dashboard + sentiment intelligence, borrower payment page |
| `docs/SUBMISSION_ABSTRACT.md` | Stage-1 submission abstract (paste-ready) |
| `docs/ARCHITECTURE_AND_WIREFRAMES.md` | Architecture diagram, trust invariants, wireframes, prototype↔production mapping |
| `docs/DISCUSSION_NOTES.md` | Innovation position (Samadhan Desk), OSS-60% plan, detailed honest-scope inventory, source reconciliation, decision log |
| `docs/THIRD_PARTY_NOTICES.md` | Every open-source component used/planned, with license (updated per adoption commit) |

## Trust invariants (tested)

1. **One case per loan account** — unique-key dedup on every ingest; paid cases never resurrect.
2. **PAID only via verified webhook** — signature-checked, amount-matched, idempotent on replay (no double posting).
3. **No nudge outside 08:00–19:00 IST or over caps** (≤1/day/case, ≤3/channel/7 days) — enforced in code, not policy.
4. **Every action audit-logged** — append-only trail, CSV-exportable.
5. **Offline actions carry UUIDs** — server-deduped on sync; paid-while-offline conflicts surface instead of overwriting.

## Honest scope

This is a hackathon prototype: the payment gateway (Razorpay test flow) and WhatsApp/SMS/email sending are **simulated behind production-shaped interfaces** (same contracts, real keys drop in for the pilot), speech-to-text uses the browser's Hindi recognition, and the portfolio is synthetic. The business logic in `core.js` is written to move server-side unchanged.

**Pilot path:** one branch, CSV intake beside the existing LMS → measure cure-rate by band, cost per recovery, GPS-verified visits, zero out-of-window contacts → multi-branch LMS API + governed propensity model trained on real outcomes (today: transparent rules + manager-reviewed learning loop).

## Future scope (simulated today → production)

| Prototype today | Future scope |
|---|---|
| Browser-only store (`localStorage`), role-switcher personas | FastAPI + PostgreSQL backend, JWT auth with server-side RBAC, real multi-device sync on one shared case record |
| Simulated Razorpay-style checkout; internally signed demo webhook | Razorpay live keys, server-side HMAC webhook verification, reconciliation + refunds |
| Nudge simulator (nothing actually sent) | WhatsApp Business API / MSG91 with template approval, real delivery/open/click callbacks |
| Browser `hi-IN` speech recognition; keyword sentiment lexicon | Indic STT provider (Awadhi/Bhojpuri dialects); governed ML propensity model with SHAP reason codes trained on lender outcomes |
| CSV intake; breach detection on app load | LMS/core-banking APIs (Finacle/FinnOne-class), bureau signals, server cron schedulers for PTP escalation & nudges |
| Link/UPI-only payments (deliberate) | Add dual-control cash collection, IVR/voicebot channel, settlement/OTS and SARFAESI/Section-138 legal workflows at scale |

Full phased roadmap: [`docs/SUBMISSION_ABSTRACT.md` §5](docs/SUBMISSION_ABSTRACT.md).

## Team

[Add team name + members/roles here before submitting.]

*Demo data is synthetic — no real borrower information. · Live demo & video links: add after deployment (`docs/SUBMISSION_ABSTRACT.md` has placeholders).*
