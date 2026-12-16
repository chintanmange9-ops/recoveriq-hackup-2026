// RecoverIQ core logic — pure functions, no I/O, no React.
// Every function here is unit-tested (core.test.js) and designed to move
// server-side unchanged for the pilot. Trust invariants:
//  1) One case per loanAccountId (dedup on ingest)
//  2) PAID only via verified webhook, idempotent on replay
//  3) No nudge outside 08:00-19:00 IST or over frequency caps

export const DEFAULT_RULES = {
  version: 1,
  dpd61to90: 30,
  dpdOver90: 35,
  missedEmisAtThreshold: 25, // missedEmis >= missedEmisThreshold (configurable default rule)
  missedEmisThreshold: 3,
  brokenPtpEach: 8,
  brokenPtpCap: 15,
  highOutstandingRatio: 10, // outstanding >= 5x EMI
  noPay60d: 10,
  selfCureHistory: -10,
  nudgeEngaged: -5,
  disputeOpen: 5,
};

export function parseISODate(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
}

export function computeDPD(dueDateISO, now = new Date()) {
  const due = parseISODate(dueDateISO);
  if (!due) return 0;
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return Math.max(0, Math.floor((today - due) / 86400000));
}

/** Amount currently due on a case: EMI arrears (missed EMIs), capped at outstanding. */
export function amountDue(c) {
  if (!c) return 0;
  const byEmi = c.emi > 0 ? c.emi * Math.max(1, c.missedEmis || 1) : c.outstanding;
  return Math.min(c.outstanding || byEmi, byEmi);
}

export function bucketForDPD(dpd) {
  if (dpd <= 30) return "SMA-0";
  if (dpd <= 60) return "SMA-1";
  if (dpd <= 90) return "SMA-2";
  return "NPA";
}

function num(v, d = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

/** Normalise one raw ingest row (CSV or seed) into a case. Returns null if no loan id. */
export function createCaseFromRow(row, now = new Date()) {
  const loanAccountId = String(
    row.loanAccountId ?? row.loan_account_id ?? row.account_id ?? row["Loan Account ID"] ?? ""
  ).trim();
  if (!loanAccountId) return null;
  const dueDate = row.dueDate ?? row.due_date ?? row["Due Date"] ?? null;
  const dpd = row.dpd != null ? num(row.dpd) : computeDPD(dueDate, now);
  return {
    id: `CASE-${loanAccountId}`,
    loanAccountId,
    borrowerName: String(row.borrowerName ?? row.borrower_name ?? row.name ?? "Borrower").trim(),
    phone: String(row.phone ?? row.mobile ?? "").trim(),
    city: String(row.city ?? "Lucknow").trim(),
    state: String(row.state ?? "Uttar Pradesh").trim(),
    pincode: String(row.pincode ?? row.pin_code ?? "").trim(),
    product: String(row.product ?? "Personal Loan").trim(),
    outstanding: num(row.outstanding ?? row.outstanding_amount ?? row["Outstanding Amount"]),
    emi: num(row.emi ?? row.emi_amount ?? row["EMI Amount"]),
    dueDate,
    dpd,
    bucket: bucketForDPD(dpd),
    missedEmis: num(row.missedEmis ?? row.missed_emis ?? 0),
    lastPayDate: row.lastPayDate ?? row.last_payment_date ?? null,
    status: "NEW",
    channel: null,
    assignedAgentId: null,
    score: 0,
    scoreReasons: [],
    band: "LOW",
    rulesVersion: DEFAULT_RULES.version,
    version: 1,
    history: [],
    promises: [],
    notes: [],
    sentiment: null,
    disputeOwner: null,
    borrowerOptOut: false,
    engaged: !!row.engaged,
    selfCureHistory: !!row.selfCureHistory,
  };
}

/**
 * Ingest rows into existing cases with dedup.
 * Same loanAccountId twice in one batch -> duplicatesSkipped (first wins).
 * Already-known account in a later batch -> updated.
 */
export function ingestRows(existing, rows, now = new Date()) {
  const byId = new Map(existing.map((c) => [c.loanAccountId, { ...c }]));
  const seenInBatch = new Set();
  const report = { added: 0, updated: 0, duplicatesSkipped: 0, invalidSkipped: 0 };
  for (const raw of rows) {
    const incoming = createCaseFromRow(raw, now);
    if (!incoming) { report.invalidSkipped++; continue; }
    if (seenInBatch.has(incoming.loanAccountId)) { report.duplicatesSkipped++; continue; }
    seenInBatch.add(incoming.loanAccountId);
    const prev = byId.get(incoming.loanAccountId);
    if (prev && prev.status !== "PAID_CONFIRMED") {
      byId.set(incoming.loanAccountId, {
        ...prev,
        outstanding: incoming.outstanding || prev.outstanding,
        emi: incoming.emi || prev.emi,
        dueDate: incoming.dueDate ?? prev.dueDate,
        dpd: incoming.dpd,
        bucket: incoming.bucket,
        missedEmis: incoming.missedEmis,
        lastPayDate: incoming.lastPayDate ?? prev.lastPayDate,
        version: prev.version + 1,
      });
      report.updated++;
    } else if (prev) {
      report.duplicatesSkipped++; // never resurrect a paid case
    } else {
      byId.set(incoming.loanAccountId, incoming);
      report.added++;
    }
  }
  return { cases: [...byId.values()], report };
}

/** Explainable scorecard. Returns { score (0-100), band, reasons:[{code,points,label}] }. */
export function scoreCase(c, rules = DEFAULT_RULES) {
  const reasons = [];
  const add = (code, points, label) => reasons.push({ code, points, label });
  if (c.dpd > 90) add("DPD_OVER_90", rules.dpdOver90, `DPD ${c.dpd} (NPA)`);
  else if (c.dpd > 60) add("DPD_61_90", rules.dpd61to90, `DPD ${c.dpd} (SMA-2)`);
  else if (c.dpd > 30) add("DPD_31_60", 15, `DPD ${c.dpd} (SMA-1)`);
  if (c.missedEmis >= rules.missedEmisThreshold)
    add("MISSED_EMIS", rules.missedEmisAtThreshold, `${c.missedEmis} missed EMIs (default ≥${rules.missedEmisThreshold})`);
  const broken = c.brokenPtps ?? (c.promises || []).filter((p) => p.status === "BROKEN").length;
  if (broken > 0) add("PTP_BROKEN", Math.min(rules.brokenPtpCap, broken * rules.brokenPtpEach), `${broken} broken promise${broken > 1 ? "s" : ""}`);
  if (c.emi > 0 && c.outstanding >= 5 * c.emi) add("HIGH_OUTSTANDING_RATIO", rules.highOutstandingRatio, "Outstanding ≥ 5× EMI");
  if (c.lastPayDate && computeDPD(c.lastPayDate, new Date()) >= 60) add("NO_PAY_60D", rules.noPay60d, "No payment in 60+ days");
  if (c.selfCureHistory) add("SELF_CURE_HISTORY", rules.selfCureHistory, "Previously self-cured a delinquency");
  if (c.engaged) add("NUDGE_ENGAGED", rules.nudgeEngaged, "Engaged with digital nudges");
  if (c.status === "DISPUTED" || c.disputeOwner) add("DISPUTE_OPEN", rules.disputeOpen, "Open dispute — routed to owner");
  const raw = reasons.reduce((s, r) => s + r.points, 0);
  const score = Math.max(0, Math.min(100, raw));
  const band = score >= 70 ? "HIGH" : score >= 40 ? "MEDIUM" : "LOW";
  return { score, band, reasons };
}

export function applyScore(c, rules = DEFAULT_RULES) {
  const { score, band, reasons } = scoreCase(c, rules);
  return { ...c, score, band, scoreReasons: reasons, rulesVersion: rules.version, bucket: bucketForDPD(c.dpd) };
}

/** PS rule: high-risk -> field agent; low-risk -> digital self-cure. Medium -> call then nudge. */
export function channelFor(scored) {
  if (scored.band === "HIGH" || scored.dpd >= 61) return { channel: "FIELD", action: "VISIT" };
  if (scored.band === "MEDIUM") return { channel: "DIGITAL", action: "CALL_THEN_NUDGE" };
  return { channel: "DIGITAL", action: "NUDGE" };
}

/** Priority order: band, then score, then amount at risk, then DPD. */
export function prioritySort(cases) {
  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  return [...cases].sort((a, b) =>
    (rank[a.band] ?? 3) - (rank[b.band] ?? 3) || b.score - a.score || b.outstanding - a.outstanding || b.dpd - a.dpd
  );
}

/**
 * Allocate by pin code (primary), workload, proven performance, seniority for high-DPD.
 * agents: [{id, name, pincodes:[], senior, recoveryRate(0..1), openCases}]
 */
export function allocateCase(c, agents) {
  const needsSenior = c.dpd >= 61 || c.band === "HIGH";
  const scored = agents.map((a) => {
    const rationale = [];
    let pts = 0;
    if ((a.pincodes || []).includes(String(c.pincode))) { pts += 50; rationale.push(`Pin-code match (${c.pincode}) +50`); }
    if (needsSenior && a.senior) { pts += 10; rationale.push("Senior agent for high-DPD +10"); }
    if (needsSenior && !a.senior) { pts -= 40; rationale.push("Junior on high-DPD case −40"); }
    const perf = Math.round((a.recoveryRate || 0) * 20);
    pts += perf; rationale.push(`Recovery rate ${Math.round((a.recoveryRate || 0) * 100)}% +${perf}`);
    const loadPenalty = (a.openCases || 0) * 2;
    pts -= loadPenalty; rationale.push(`Load ${a.openCases || 0} open cases −${loadPenalty}`);
    return { agentId: a.id, pts, rationale };
  }).sort((x, y) => y.pts - x.pts || x.agentId.localeCompare(y.agentId));
  return scored[0] || null;
}

export function kolkataHour(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23",
  }).formatToParts(date);
  return Number(parts.find((p) => p.type === "hour")?.value ?? -1);
}

export function isWithinContactWindow(date = new Date()) {
  const h = kolkataHour(date);
  return h >= 8 && h < 19;
}

/**
 * Nudge guardrails. log: [{caseId, channel, ts}]
 * Caps: <=3 per channel per case per 7 days; <=1 nudge per case per day (all channels).
 */
export function canSendNudge({ log, caseId, channel, now = new Date(), overrideQuietHours = false, borrowerOptOut = false }) {
  if (borrowerOptOut) return { allowed: false, reasonCode: "OPTED_OUT", message: "Borrower has opted out of digital nudges." };
  if (!isWithinContactWindow(now) && !overrideQuietHours)
    return { allowed: false, reasonCode: "QUIET_HOURS", message: "Outside RBI contact window (08:00–19:00 IST). Next window opens 08:00 IST." };
  const t = now.getTime();
  const sameCase = log.filter((l) => l.caseId === caseId);
  const in7dChannel = sameCase.filter((l) => l.channel === channel && t - new Date(l.ts).getTime() < 7 * 86400000).length;
  if (in7dChannel >= 3) return { allowed: false, reasonCode: "CAP_CHANNEL_7D", message: `Frequency cap: max 3 ${channel} nudges per case per 7 days.` };
  const in1d = sameCase.filter((l) => t - new Date(l.ts).getTime() < 86400000).length;
  if (in1d >= 1) return { allowed: false, reasonCode: "CAP_DAY", message: "Frequency cap: max 1 nudge per case per day (all channels)." };
  return { allowed: true, reasonCode: "OK", message: `Allowed${overrideQuietHours && !isWithinContactWindow(now) ? " (quiet-hours demo override — audited)" : ""}.` };
}

// --- Demo webhook signing (production: HMAC-SHA256 verified server-side with Razorpay) ---
export function signWebhook(payload, secret) {
  const s = `${payload.gatewayPaymentId}.${payload.caseId}.${payload.amount}.${secret}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
export function verifyWebhook(payload, secret) {
  return !!payload?.signature && payload.signature === signWebhook(payload, secret);
}

/**
 * Confirm a payment from a webhook. PAID_CONFIRMED only if signature verifies,
 * amount matches, and this gatewayPaymentId has not posted before (idempotent).
 * Returns new payments array + outcome; never mutates inputs.
 */
export function confirmPayment(payments, webhook, expectedAmount, secret) {
  if (!verifyWebhook(webhook, secret))
    return { ok: false, duplicate: false, reason: "BAD_SIGNATURE", payments };
  if (payments.some((p) => p.gatewayPaymentId === webhook.gatewayPaymentId && p.status === "PAID_CONFIRMED"))
    return { ok: true, duplicate: true, reason: "DUPLICATE_IGNORED", payments };
  if (Number(webhook.amount) !== Number(expectedAmount))
    return { ok: false, duplicate: false, reason: "AMOUNT_MISMATCH", payments };
  const record = {
    gatewayPaymentId: webhook.gatewayPaymentId,
    caseId: webhook.caseId,
    amount: Number(webhook.amount),
    status: "PAID_CONFIRMED",
    receiptId: `RCPT-${webhook.gatewayPaymentId}`,
    ts: new Date().toISOString(),
  };
  return { ok: true, duplicate: false, reason: "CONFIRMED", payments: [...payments, record], record };
}

// --- Sentiment (transparent lexicon; roadmap: Indic sentiment model) ---
const POS_WORDS = ["will pay", "pay karunga", "pay kar dunga", "salary aayegi", "salary coming", "kal dunga", "aaj dunga", "promise karta", "will pay on", "paisa aa gaya", "ready to pay", "payment kar dunga", "next week dunga", "28 ko dunga", "paying today"];
const NEG_WORDS = ["job loss", "no money", "paisa nahi", "nahi hai", "hospital", "medical", "band ho gaya", "shop closed", "cannot pay", "not possible", "pareshani", "karz", "dhandha band", "no income", "salary nahi aayi", "will not pay", "nahi dunga"];

export function sentimentClassify(text) {
  const t = ` ${String(text || "").toLowerCase()} `;
  const pos = POS_WORDS.filter((w) => t.includes(w)).length;
  const neg = NEG_WORDS.filter((w) => t.includes(w)).length;
  const label = pos > neg ? "POSITIVE" : neg > pos ? "NEGATIVE" : "NEUTRAL";
  return { label, posHits: pos, negHits: neg };
}

export function aggregateSentiment(cases) {
  const group = (list) => {
    const g = { total: list.length, positive: 0, neutral: 0, negative: 0 };
    for (const c of list) {
      if (c.sentiment === "POSITIVE") g.positive++;
      else if (c.sentiment === "NEGATIVE") g.negative++;
      else if (c.sentiment) g.neutral++;
    }
    const scored = g.positive + g.neutral + g.negative;
    g.posPct = scored ? Math.round((g.positive / scored) * 100) : 0;
    g.negPct = scored ? Math.round((g.negative / scored) * 100) : 0;
    g.mood = g.posPct >= 50 ? "POSITIVE" : g.negPct >= 40 ? "NEGATIVE" : "MIXED";
    return g;
  };
  const cities = {};
  for (const c of cases) (cities[c.city] ||= []).push(c);
  const byCity = Object.entries(cities).map(([city, list]) => ({ city, ...group(list) }))
    .sort((a, b) => b.posPct - a.posPct);
  return { byCity, state: { state: "Uttar Pradesh", ...group(cases) } };
}

/** Promises whose date has passed while still OPEN -> broken. */
export function findBrokenPromises(cases, now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const out = [];
  for (const c of cases) for (const p of c.promises || []) {
    const d = parseISODate(p.date);
    if (p.status === "OPEN" && d && d < today) out.push({ caseId: c.id, promiseId: p.id });
  }
  return out;
}

/**
 * Dashboard metrics — computed from data only.
 * recoveredAmount from PAID_CONFIRMED payments; leaderboard from real assignments/outcomes.
 */
export function computeMetrics(cases, agents, payments, { agentCostTotal = 0 } = {}) {
  const recoveredAmount = payments.filter((p) => p.status === "PAID_CONFIRMED").reduce((s, p) => s + p.amount, 0);
  const dueAmount = cases.reduce((s, c) => s + amountDue(c), 0); // amounts currently due (EMI arrears), not total outstanding
  const ageing = { "SMA-0": 0, "SMA-1": 0, "SMA-2": 0, "NPA": 0 };
  for (const c of cases) ageing[bucketForDPD(c.dpd)]++;
  const leaderboard = agents.map((a) => {
    const mine = cases.filter((c) => c.assignedAgentId === a.id);
    const recovered = payments.filter((p) => p.status === "PAID_CONFIRMED" && mine.some((c) => c.id === p.caseId)).reduce((s, p) => s + p.amount, 0);
    const visits = cases.reduce((s, c) => s + (c.history || []).filter((h) => h.type === "VISIT" && h.agentId === a.id).length, 0);
    const promises = mine.flatMap((c) => c.promises || []);
    const kept = promises.filter((p) => p.status === "KEPT").length;
    const resolved = promises.filter((p) => p.status !== "OPEN").length;
    return {
      agentId: a.id, name: a.name, openCases: mine.length, recovered,
      visits, ptpKeptPct: resolved ? Math.round((kept / resolved) * 100) : null,
    };
  }).sort((x, y) => y.recovered - x.recovered || y.visits - x.visits);
  return {
    totalCases: cases.length,
    paidCases: cases.filter((c) => c.status === "PAID_CONFIRMED").length,
    recoveredAmount,
    dueAmount,
    collectionRatePct: dueAmount ? Math.round((recoveredAmount / dueAmount) * 1000) / 10 : 0,
    costPer100Recovered: recoveredAmount ? Math.round((agentCostTotal / recoveredAmount) * 10000) / 100 : null,
    ageing,
    leaderboard,
    escalationCount: cases.filter((c) => c.status === "ESCALATED" || c.status === "DISPUTED" || (c.promises || []).some((p) => p.status === "BROKEN")).length,
  };
}

export function formatINR(n) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);
}
