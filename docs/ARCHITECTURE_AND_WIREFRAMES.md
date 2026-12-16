# RecoverIQ — Architecture & Wireframes

_Hack UP 2026 · Track: Open Innovation & Public Infrastructure (Next-Gen Fintech) · Selected PS (Open Innovation): AI-Powered Debt Collections for Banks and NBFCs_

## 1. System architecture

```mermaid
flowchart LR
    subgraph Borrower["Borrower channels (simulated in prototype)"]
        WA[WhatsApp / SMS / Email nudge]
        PAY[Secure payment link]
    end
    subgraph Clients["PWA clients (one codebase, role-based routing)"]
        AG[Agent — offline outbox]
        M2[Manager L2]
        M1[Manager L1]
        EX[Executive]
    end
    subgraph API["Backend API"]
        INTAKE[Intake & dedup<br/>unique loan_account_id]
        SCORE[Scoring engine<br/>rules v1, reason codes]
        ALLOC[Channel decision<br/>+ allocation]
        NUDGE[Nudge scheduler<br/>quiet hours + caps]
        WH[Payment webhook<br/>signature + idempotency]
        SENT[Sentiment aggregation<br/>city / state]
        AUDIT[Audit log<br/>append-only]
    end
    DB[(PostgreSQL<br/>cases · payments · interactions<br/>audit · rules_versions)]
    GW[Razorpay / UPI<br/>test mode in prototype]

    AG & M2 & M1 & EX --> API
    WA --> PAY --> GW -->|signed webhook ONLY| WH
    INTAKE --> DB
    SCORE --> ALLOC --> DB
    NUDGE --> WA
    API --> AUDIT --> DB
    SENT --> DB
```

### Trust invariants (the demo is built around these)
1. **One case per `loan_account_id`** — unique constraint; re-uploads upsert + report.
2. **`PAID` is unreachable except via verified webhook**; idempotency key `caseId + gatewayPaymentId` makes replays no-ops.
3. **No nudge outside 08:00–19:00 IST, none over cap** — enforced server-side, not in UI.
4. **Every mutation writes an audit row** in the same transaction.
5. **Offline actions carry client UUIDs**; server dedups; paid-while-offline conflicts surface to the agent instead of overwriting.

### Prototype ↔ production mapping
| Prototype (this repo) | Production pilot |
|---|---|
| `src/core.js` pure logic (scoring, dedup, allocation, caps, webhook verify, sentiment, metrics) | Same functions server-side in FastAPI |
| Browser localStorage store + simulated API latency/offline outbox | PostgreSQL + REST, real multi-device sync |
| Payment modal simulating gateway + webhook | Razorpay live keys, real signature verification |
| Nudge simulator logging SENT/OPENED | WhatsApp Business API / MSG91 behind same `send()` interface |
| Web Speech API (hi-IN) | Indic STT provider (Hindi/Awadhi/Bhojpuri) |
| Seeded synthetic UP portfolio (150 accounts, 6 hub cities) | Lender LMS export via CSV → API |

---

## 2. Wireframes (text layouts — implemented in `prototype/`)

### 2.1 Agent — Worklist (mobile-first, one-thumb)
```
┌─────────────────────────────────────┐
│ RecoverIQ   Agent: R. Verma ▾  ●Online│  ← offline toggle + outbox badge
├─────────────────────────────────────┤
│ TODAY · Kanpur route · 12 cases     │
│ ┌─────────────────────────────────┐ │
│ │ ★ 92 · DPD 74 · ₹18,400 due     │ │  ← priority = score band, then ₹, then DPD
│ │ Suresh Kumar · 208001           │ │     reason chips: [4 missed EMIs +25] [PTP broken +8]
│ │ [Call] [Visit] [•••]            │ │
│ └─────────────────────────────────┘ │
│ ┌─────────────────────────────────┐ │
│ │ ★ 61 · DPD 38 · ₹6,200 due      │ │
│ │ ...                             │ │
│ └─────────────────────────────────┘ │
└─────────────────────────────────────┘
```

### 2.2 Case 360 + actions (agent & manager)
```
┌─────────────────────────────────────┐
│ ← Case LK-1042        ★ 74 HIGH     │
│ Borrower ••••4321 · Lucknow 226001  │
│ Due ₹18,400 · 4 missed EMIs · DPD74 │
│ Score reasons: DPD61-90 +30 · ...   │
├─────────────────────────────────────┤
│ [🎤 Voice note] [✎ Type note]       │  ← borrower's words, hi-IN STT, timestamped
│ Transcript: "salary 28 ko aayegi…"  │
│ Reason tag: Income delay · PTP 28th │
├─────────────────────────────────────┤
│ Visit: [📍 Check-in (GPS+time)]     │
│ Outcome: ( ) Paid-link ( ) PTP date │
│          ( ) Dispute ( ) Unreachable│
│ [Send WhatsApp nudge] [Log call]    │
├─────────────────────────────────────┤
│ History: calls · visits · payments  │
│ Promises: 28 Jan ₹6,000 · OPEN      │
│ Payments: LINK_SENT → PAID_CONFIRMED│  ← only via webhook
└─────────────────────────────────────┘
```

### 2.3 Manager L2 — Allocation & escalations
```
┌──────────────────────────────────────────────┐
│ Allocation board        Broken-PTP queue (3) │
│ Agent        Open  High  Recovered₹  [Reassign]│
│ R. Verma       18     6    ₹42,300   ▾        │
│ A. Singh       21     3    ₹38,900   ▾        │
│ ──────────────────────────────────────────── │
│ Escalations: LK-2211 PTP broken ×1 → recontact│
│              KN-0877 Dispute → owner: Legal   │
│ Live feed: 11:02 Visit KN-1042 ✓ GPS verified │
└──────────────────────────────────────────────┘
```

### 2.4 Executive — KPIs + sentiment
```
┌──────────────────────────────────────────────┐
│ Collection rate 68% · Cost/recovery ₹74      │
│ Ageing: SMA0 ▮▮▮▮▮▮  SMA1 ▮▮▮▮  SMA2 ▮▮  NPA ▮ │
│ UP repayment mood: MIXED ▲ improving         │
│ ┌─Lucknow 62% pos─┐ ┌─Kanpur 55% pos─┐       │
│ ├─Gorakhpur 31% ⚠ ┐ └─Varanasi 58% ──┘       │
│ └─────────────────┘ drill → cases            │
│ Leaderboard (real data): recovered ₹, PTP-kept%│
└──────────────────────────────────────────────┘
```

### 2.5 Borrower payment page (link landing — no login)
```
┌─────────────────────────────────────┐
│ Demo NBFC · Secure payment          │
│ Amount due: ₹6,200 (EMI ×2)         │
│ [ Pay with UPI ]                    │  ← Razorpay test checkout in pilot
│ After payment: verified by webhook  │
│ → instant receipt, case updated     │
└─────────────────────────────────────┘
```

## 3. Data model (core tables)
`cases` (unique loan_account_id, status, score+reasons JSONB, rules_version, version), `agents`, `assignments`, `interactions` (call/visit/note/nudge/PTP), `promises`, `payments` (unique idempotency key, gateway ids), `nudges`, `audit_log` (append-only), `rules_versions`.

## 4. Future scope

The prototype↔production table (§1) is the contract; the phased plan (full detail in `SUBMISSION_ABSTRACT.md` §5):
1. **Real rails:** FastAPI + PostgreSQL serving `core.js` unchanged, JWT/RBAC, Razorpay live webhooks (server-side HMAC), WhatsApp Business API/MSG91 sends, server cron for PTP/nudge schedulers.
2. **Lender integration:** LMS/core-banking APIs replacing CSV, bureau signals, DPDP retention/opt-out sync.
3. **Intelligence:** Indic STT provider (Awadhi/Bhojpuri), governed ML propensity model with SHAP reasons (rules as auditable fallback), multilingual sentiment model.
4. **Scale:** multi-branch rollout, agency management, settlement/OTS + SARFAESI/Section-138 legal workflows, dual-control cash collection, IVR/voicebot channel, Hindi UI.
