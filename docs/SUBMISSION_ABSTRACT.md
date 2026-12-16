# Hack Uttar Pradesh 2026 — Stage 1 Submission Abstract

| | |
|---|---|
| **Team name** | [YOUR TEAM NAME] |
| **Team members** | [Name — Role] × up to 4 |
| **Track** | Open Innovation & Public Infrastructure *(Next-Gen Fintech)* |
| **Selected PS (Open Innovation)** | AI-Powered Debt Collections Platform for Banks and NBFCs |
| **Live demo** | [PASTE DEPLOYED URL] |
| **Demo video (2–3 min)** | [PASTE VIDEO LINK] |
| **GitHub** | [PASTE REPO URL] |

---

## 1. Problem

India's bank NPAs are at multi-decade lows (~2.1% GNPA, Sep 2025), but the stress that remains is **retail, MSME and microfinance debt** — lakhs of small accounts that must be worked individually, early, and auditably. RBI reporting shows microfinance 31–180 DPD rising from 4.3% (Sep 2024) to 6.2% (Mar 2025); industry estimates put early-bucket digital collection at ~1–3% of amount due versus 15–25% for late-stage recovery. Every week an account rolls from 1–30 DPD to 61–90, cure probability falls and cost-to-collect multiplies.

Yet at branch level, collections still run on spreadsheets and personal phones: the same account chased by three people, every delinquent treated alike regardless of risk, field visits that cannot be verified, promises-to-pay that evaporate, cases marked "paid" on an agent's word, and RBI fair-practice rules (contact only 8 AM–7 PM, no harassment, complete audit trail) dependent on agent memory. In Uttar Pradesh — a ₹34,000+ crore microfinance economy, Hindi-first borrowers, low-connectivity field routes, and ticket sizes where an unnecessary ₹400 visit destroys the economics — this fragmentation is the problem. Enterprise collections suites exist, but they are legal-heavy, core-banking-scale products priced for large banks, not for a district NBFC-MFI pilot.

## 2. Solution — RecoverIQ

**One case. One trail. Full visibility.** RecoverIQ is a mobile-first, offline-capable platform built around a **single shared case record per overdue account** — belonging to the portfolio, not to an agent or a device.

1. **Case intake without duplicates.** A manager uploads the overdue dump (CSV); the system creates exactly one case per loan account, recomputes DPD/bucket (SMA-0/1/2/NPA), and reports new/updated/skipped-duplicate counts.
2. **Explainable risk scoring.** Every case gets a 0–100 score from a transparent, versioned rule set — DPD bucket, missed-EMI count against a *configurable* default threshold, broken promises, outstanding-to-EMI ratio, engagement — with **reason codes shown on the case** ("DPD 61–90 +30 · 4 missed EMIs +25"). Within a band, queue order follows propensity-to-pay signals so agents work *winnable* high-risk cases first.
3. **Channel decision + allocation.** Low-risk cases go to digital self-cure; high-risk to field agents. Assignment is automatic by **pin code → workload balance → proven performance → seniority for high-DPD**, with one-tap manager reassignment. All of it is audit-logged.
4. **Field enablement (offline-first PWA).** Agents get a prioritised, route-ordered worklist with full case history, call/visit logs, and GPS+timestamp check-ins. Work continues in dead zones: every action queues in an offline outbox with a client UUID and syncs safely on reconnect (server-side dedup; conflicts surfaced, never silently overwritten).
5. **Borrower voice, captured.** The agent records the borrower's actual statement — reason for non-payment, promised date, circumstances — **by voice (Hindi-first speech-to-text; multilingual Indic roadmap) or text**, timestamped to the case. These notes aggregate into a **city/state repayment-sentiment view**: leadership sees, for example, Gorakhpur turning negative before it becomes a 90-DPD bucket.
6. **Digital self-cure.** WhatsApp/SMS/email nudges carry secure per-case UPI payment links, dispatched only inside RBI contact hours (08:00–19:00 IST) under server-enforced frequency caps and opt-out honouring.
7. **Payments you can trust.** A case becomes **PAID only on verified payment-gateway webhook confirmation** — idempotent, replay-safe, no double posting — followed by an instant digital receipt. (Cash collection is deliberately out of scope: leakage-resistant by design.)
8. **Promise tracking + escalation.** Every promise-to-pay is tracked; broken promises auto-raise the score, set the next action, and escalate to the L2 manager. Disputes route to a named owner with an SLA view.
9. **Visibility + learning loop.** Role-restricted dashboards (Agent / Manager L2 / Manager L1 / Executive) show collection rate, ageing, cost per recovery, live field activity, and a leaderboard computed from **real outcomes only**. Outcomes feed a manager-reviewed rules panel — weights are tuned transparently, versioned, and never silently auto-applied. That is the credible path from rule-based v1 to a governed propensity model trained on the lender's own portfolio.

Security/compliance are enforced in code, not remembered by humans: least-privilege RBAC, masked borrower data, append-only audit log with CSV export, and configurable retention.

## 3. Architecture & feasibility

```
Borrower: WhatsApp/SMS/Email nudge ──► secure payment link ──► UPI payment
                                                         │ signed webhook (only path to PAID)
Agent/Manager/Executive PWA (React, offline outbox) ──► API ──► Scoring · Allocation · Nudge scheduler
                                                               └─ PostgreSQL: cases · payments · audit · rules
```

React PWA + Python/FastAPI (prototype: logic isolated so it ports server-side unchanged) + PostgreSQL. Production integrations slot behind stable interfaces: payment gateway (Razorpay test mode in prototype), messaging providers (simulator in prototype, WhatsApp Business API in pilot), LMS/core-banking via CSV/API. The prototype ships with a labelled synthetic 150-account portfolio across Riwa's six hub cities (Noida, Lucknow, Kanpur, Prayagraj, Gorakhpur, Varanasi) — no real borrower data.

## 4. Impact & pilot path

Week-1 pilot: one branch, one product, CSV intake beside the existing LMS. Success metrics: cure rate by risk band, cost per recovery, % visits GPS-verified, broken-promise escalation closure, zero out-of-window contacts. Then multi-branch → LMS API + bureau signals → portfolio-level sentiment early-warning. RecoverIQ also aligns with Track 01's vernacular mandate through its Hindi-first voice notes (Awadhi/Bhojpuri/Indic STT roadmap).

## 5. Demo (3 minutes)

Upload CSV → dedup + ranked queue with reasons → low-risk case receives a Hindi nudge + payment link; high-risk case auto-assigns to the nearest senior agent → agent works offline, GPS check-in, records the borrower's Hindi voice note → borrower pays; case flips to PAID_CONFIRMED only on webhook → a broken promise escalates; the executive sentiment map updates. *One case. One trail. Full visibility.*
