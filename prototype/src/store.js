// RecoverIQ store — simulated API + persistence for the prototype.
// In production this hook is replaced by fetch() calls to the FastAPI backend;
// the action signatures stay the same. All state lives in one shared case
// record (localStorage here, PostgreSQL in pilot) so Agent/Manager/Executive
// views always agree. Integrations are simulated and audited as such.
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_RULES, ingestRows, applyScore, channelFor, allocateCase,
  canSendNudge, signWebhook, confirmPayment, sentimentClassify, findBrokenPromises,
} from "./core.js";
import { buildSeed } from "./seed.js";

const LS_KEY = "recoveriq_prototype_v1";
export const DEMO_SECRET = "demo_secret_do_not_use_in_production"; // production: server-side HMAC secret
const uid = (p) => `${p}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
const nowISO = () => new Date().toISOString();

export function amountDue(c) {
  if (!c) return 0;
  const byEmi = c.emi > 0 ? c.emi * Math.max(1, c.missedEmis || 1) : c.outstanding;
  return Math.min(c.outstanding || byEmi, byEmi);
}

export function parseCSV(text) {
  const rows = [];
  let row = [], field = "", inQ = false;
  const src = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQ) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const clean = rows.filter((r) => r.some((c) => String(c).trim() !== ""));
  if (!clean.length) return [];
  const headers = clean[0].map((h) => String(h).trim());
  return clean.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()])));
}

function enrichAgents(agents, cases) {
  return agents.map((a) => ({ ...a, openCases: cases.filter((c) => c.assignedAgentId === a.id && c.status !== "PAID_CONFIRMED").length }));
}

function rescore(c, rules, { keepChannel = false } = {}) {
  const scored = applyScore({ ...c }, rules);
  if (keepChannel || scored.status === "PAID_CONFIRMED" || scored.status === "DISPUTED")
    return { ...scored, channel: c.channel ?? scored.channel, nextAction: c.nextAction };
  const ch = channelFor(scored);
  return { ...scored, channel: ch.channel, nextAction: ch.action };
}

function auditEntry(actor, action, caseId, detail) {
  return { id: uid("audit"), ts: nowISO(), actor, action, caseId: caseId || null, detail };
}

function hydrateBrokenPromises(state) {
  const broken = findBrokenPromises(state.cases);
  if (!broken.length) return state;
  const keys = new Set(broken.map((b) => `${b.caseId}:${b.promiseId}`));
  const cases = state.cases.map((c) => {
    if (!c.promises?.some((p) => keys.has(`${c.id}:${p.id}`))) return c;
    const updated = {
      ...c,
      promises: c.promises.map((p) => keys.has(`${c.id}:${p.id}`) ? { ...p, status: "BROKEN" } : p),
      status: c.status === "PAID_CONFIRMED" ? c.status : "ESCALATED",
      history: [...(c.history || []), { id: uid("h"), ts: nowISO(), type: "SYSTEM", agentId: null, text: "Promise-to-pay broken (date passed) — auto-escalated to L2 manager." }],
    };
    return rescore(updated, state.rules);
  });
  const audit = [...broken.map((b) => auditEntry("SYSTEM", "PTP_BROKEN_AUTO_ESCALATE", b.caseId, "Promise date passed without payment; case escalated, score raised.")), ...state.audit];
  return { ...state, cases, audit };
}

function initialState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.cases?.length) return { rules: DEFAULT_RULES, ...parsed };
    }
  } catch { /* fall through to seed */ }
  return hydrateBrokenPromises({ rules: DEFAULT_RULES, ...buildSeed() });
}

export function useRecoverIQ() {
  const [state, setState] = useState(initialState);
  const ref = useRef(state);
  const [toasts, setToasts] = useState([]);
  ref.current = state;

  useEffect(() => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch { /* quota/unavailable: demo still works in-memory */ }
  }, [state]);

  const toast = (msg, type = "info") => {
    const id = uid("toast");
    setToasts((t) => [...t.slice(-3), { id, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  };

  const commit = (next) => { ref.current = next; setState(next); return next; };
  const patchCase = (s, caseId, fn) => s.cases.map((c) => (c.id === caseId ? fn({ ...c }) : c));

  function withAudit(s, entry) {
    return { ...s, audit: [entry, ...s.audit].slice(0, 500) };
  }

  // ---------- agent actions (offline-aware) ----------
  function agentAction(caseId, kind, build) {
    const s = ref.current;
    const actor = s.agents.find((a) => a.id === s.myAgentId)?.name || "Agent";
    const outboxUuid = !s.online ? uid("obx") : null;
    let created = null;
    let nextCases = patchCase(s, caseId, (c) => {
      const out = build(c, outboxUuid);
      created = out.created;
      const updated = { ...c, ...out.patch, version: c.version + 1 };
      return rescore(updated, s.rules);
    });
    let next = { ...s, cases: nextCases };
    if (outboxUuid) {
      next = {
        ...next,
        outbox: [...next.outbox, { uuid: outboxUuid, caseId, kind, label: outboxUuidLabel(kind), ts: nowISO(), promiseId: created?.promiseId || null, status: "QUEUED" }],
      };
      toast("Offline — action queued and will sync on reconnect.", "warn");
    }
    next = withAudit(next, auditEntry(actor, kind, caseId, outboxUuid ? `${kind} queued offline (UUID ${outboxUuid.slice(0, 10)}…)` : kind));
    return commit(next);
  }
  function outboxUuidLabel(kind) {
    return { CALL_LOGGED: "Call logged", VISIT_CHECKIN: "Visit check-in", NOTE_ADDED: "Borrower note", OUTCOME_PTP: "Promise-to-pay", OUTCOME_DISPUTE: "Dispute raised", OUTCOME_UNREACHABLE: "Unreachable outcome", OUTCOME_ADDRESS: "Address review" }[kind] || kind;
  }

  const logCall = (caseId, text) => agentAction(caseId, "CALL_LOGGED", (c, obx) => ({
    created: {},
    patch: { history: [...c.history, { id: uid("h"), ts: nowISO(), type: "CALL", agentId: ref.current.myAgentId, text: text || "Call attempted.", outboxUuid: obx, pendingSync: !!obx }] },
  }));

  const checkInVisit = (caseId, gps) => agentAction(caseId, "VISIT_CHECKIN", (c, obx) => ({
    created: {},
    patch: { engaged: true, history: [...c.history, { id: uid("h"), ts: nowISO(), type: "VISIT", agentId: ref.current.myAgentId, text: `Field visit check-in (${gps.source === "device" ? "GPS" : "mock GPS — permission unavailable"}) at ${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}.`, gps, outboxUuid: obx, pendingSync: !!obx }] },
  }));

  const addNote = (caseId, text, source = "TEXT") => {
    const s = sentimentClassify(text);
    agentAction(caseId, "NOTE_ADDED", (c, obx) => ({
      created: {},
      patch: {
        sentiment: s.label, engaged: true,
        notes: [...c.notes, { id: uid("n"), ts: nowISO(), text, lang: "hi-IN", source, agentId: ref.current.myAgentId, sentiment: s.label, outboxUuid: obx, pendingSync: !!obx }],
        history: [...c.history, { id: uid("h"), ts: nowISO(), type: "NOTE", agentId: ref.current.myAgentId, text: `Borrower note (${source === "VOICE" ? "voice, hi-IN STT" : "typed"}): “${text}”`, outboxUuid: obx, pendingSync: !!obx }],
      },
    }));
    toast(`Note saved. Borrower sentiment: ${s.label.toLowerCase()}.`, "ok");
  };

  const setOutcome = (caseId, outcome, opts = {}) => {
    if (outcome === "PTP") {
      agentAction(caseId, "OUTCOME_PTP", (c, obx) => {
        const promise = { id: uid("p"), date: opts.date, amount: Number(opts.amount) || amountDue(c), status: "OPEN", outboxUuid: obx, pendingSync: !!obx };
        return {
          created: { promiseId: promise.id },
          patch: { status: "PTP", promises: [...c.promises, promise], history: [...c.history, { id: uid("h"), ts: nowISO(), type: "PTP", agentId: ref.current.myAgentId, text: `Promise-to-pay: ${formatDate(opts.date)} · ${opts.amount ? "₹" + Number(opts.amount).toLocaleString("en-IN") : "amount due"}`, outboxUuid: obx, pendingSync: !!obx }] },
        };
      });
    } else if (outcome === "DISPUTE") {
      agentAction(caseId, "OUTCOME_DISPUTE", (c, obx) => ({
        created: {},
        patch: { status: "DISPUTED", disputeOwner: opts.owner || "Collections L2", history: [...c.history, { id: uid("h"), ts: nowISO(), type: "SYSTEM", agentId: ref.current.myAgentId, text: `Dispute raised — routed to ${opts.owner || "Collections L2"}. ${opts.reason || ""}`, outboxUuid: obx, pendingSync: !!obx }] },
      }));
    } else if (outcome === "UNREACHABLE") {
      agentAction(caseId, "OUTCOME_UNREACHABLE", (c, obx) => ({
        created: {},
        patch: { history: [...c.history, { id: uid("h"), ts: nowISO(), type: "VISIT", agentId: ref.current.myAgentId, text: "Borrower unreachable at visit/call.", outboxUuid: obx, pendingSync: !!obx }] },
      }));
    } else if (outcome === "ADDRESS_WRONG") {
      agentAction(caseId, "OUTCOME_ADDRESS", (c, obx) => ({
        created: {},
        patch: { dataQuality: "ADDRESS_REVIEW", history: [...c.history, { id: uid("h"), ts: nowISO(), type: "SYSTEM", agentId: ref.current.myAgentId, text: "Address incorrect — flagged for manager data review.", outboxUuid: obx, pendingSync: !!obx }] },
      }));
    }
  };

  // ---------- connectivity / sync ----------
  function syncOutbox() {
    const s = ref.current;
    const queued = s.outbox.filter((o) => o.status === "QUEUED");
    if (!queued.length) return;
    let cases = s.cases;
    const results = [];
    for (const item of queued) {
      const c = cases.find((x) => x.id === item.caseId);
      const paidMeanwhile = c?.status === "PAID_CONFIRMED" && item.kind === "OUTCOME_PTP";
      if (paidMeanwhile) {
        cases = cases.map((x) => x.id !== item.caseId ? x : {
          ...x,
          promises: x.promises.filter((p) => p.id !== item.promiseId),
          history: [...x.history, { id: uid("h"), ts: nowISO(), type: "SYSTEM", agentId: null, text: "Offline promise-to-pay conflicted with a confirmed payment and was discarded (case already PAID_CONFIRMED)." }],
        });
        results.push({ item, status: "CONFLICT" });
      } else {
        cases = cases.map((x) => x.id !== item.caseId ? x : {
          ...x,
          history: (x.history || []).map((h) => h.outboxUuid === item.uuid ? { ...h, pendingSync: false } : h),
          notes: (x.notes || []).map((n) => n.outboxUuid === item.uuid ? { ...n, pendingSync: false } : n),
          promises: (x.promises || []).map((p) => p.outboxUuid === item.uuid ? { ...p, pendingSync: false } : p),
        });
        results.push({ item, status: "SYNCED" });
      }
    }
    const conflicts = results.filter((r) => r.status === "CONFLICT");
    const synced = results.filter((r) => r.status === "SYNCED");
    let next = {
      ...s, cases,
      outbox: [
        ...s.outbox.filter((o) => o.status === "CONFLICT"),
        ...conflicts.map((r) => ({ ...r.item, status: "CONFLICT" })),
      ],
    };
    next = withAudit(next, auditEntry("SYSTEM", "OUTBOX_SYNC", null, `Synced ${synced.length} offline action(s); ${conflicts.length} conflict(s) flagged.`));
    commit(next);
    if (synced.length) toast(`Back online — ${synced.length} queued action(s) synced.`, "ok");
    if (conflicts.length) toast(`${conflicts.length} offline action(s) conflicted with confirmed payments and were discarded safely.`, "warn");
  }

  const setOnline = (v) => {
    commit({ ...ref.current, online: v });
    if (v) setTimeout(syncOutbox, 350);
    else toast("You are offline. Agent actions will queue in the outbox.", "warn");
  };

  // ---------- manager actions ----------
  function ingestCSVText(text, actor = "Manager L2") {
    const rows = parseCSV(text);
    if (!rows.length) { toast("No rows found. Check the CSV header row.", "err"); return null; }
    const s = ref.current;
    const { cases: merged, report } = ingestRows(s.cases, rows, new Date());
    let cases = merged.map((c) => (report && merged.includes(c) ? c : c));
    // Score + route + allocate newly added cases progressively
    cases = cases.map((c) => {
      const isNewHere = rows.some((r) => String(r.loan_account_id ?? r.loanAccountId ?? "").trim() === c.loanAccountId);
      if (!isNewHere) return c;
      let scored = rescore(c, s.rules);
      if (scored.status === "NEW" && scored.channel === "FIELD") {
        const alloc = allocateCase(scored, enrichAgents(s.agents, cases));
        if (alloc) { scored = { ...scored, assignedAgentId: alloc.agentId, assignmentRationale: alloc.rationale, status: "ASSIGNED" }; }
      } else if (scored.status === "NEW") scored = { ...scored, status: "DIGITAL_TRACK" };
      return scored;
    });
    let next = { ...s, cases, ingestedReports: [report, ...(s.ingestedReports || [])] };
    next = withAudit(next, auditEntry(actor, "CASES_INGESTED", null, `CSV intake: ${report.added} added, ${report.updated} updated, ${report.duplicatesSkipped} duplicates skipped, ${report.invalidSkipped} invalid.`));
    commit(next);
    toast(`Intake complete: ${report.added} new case(s), ${report.updated} updated, ${report.duplicatesSkipped} duplicate(s) skipped.`, "ok");
    return report;
  }

  const reassign = (caseId, agentId, actor = "Manager L2") => {
    const s = ref.current;
    const agent = s.agents.find((a) => a.id === agentId);
    let next = { ...s, cases: patchCase(s, caseId, (c) => ({ ...c, assignedAgentId: agentId, status: c.status === "DIGITAL_TRACK" ? "ASSIGNED" : c.status })) };
    next = withAudit(next, auditEntry(actor, "CASE_REASSIGNED", caseId, `Reassigned to ${agent?.name || agentId}.`));
    commit(next); toast(`Case reassigned to ${agent?.name || agentId}.`, "ok");
  };

  const sendNudge = (caseObj, channel, { override = false, actor = "Manager L2" } = {}) => {
    const s = ref.current;
    if (!s.online) { toast("Offline — nudges need a connection. Action blocked (by design).", "err"); return { allowed: false }; }
    const verdict = canSendNudge({ log: s.nudges, caseId: caseObj.id, channel, now: new Date(), overrideQuietHours: override, borrowerOptOut: !!caseObj.borrowerOptOut });
    if (!verdict.allowed) { toast(verdict.message, "err"); return verdict; }
    const entry = { id: uid("nudge"), caseId: caseObj.id, channel, ts: nowISO(), status: "SENT (simulated delivery)", overrideUsed: override };
    let next = {
      ...s, nudges: [...s.nudges, entry],
      cases: patchCase(s, caseObj.id, (c) => rescore({ ...c, engaged: true, history: [...c.history, { id: uid("h"), ts: nowISO(), type: "NUDGE", agentId: null, text: `${channel} nudge sent (simulator) with secure payment link.${override ? " Quiet-hours demo override used." : ""}` }] }, s.rules)),
    };
    next = withAudit(next, auditEntry(actor, "NUDGE_SENT", caseObj.id, `${channel} nudge sent via simulator${override ? " with audited quiet-hours override" : ""}.`));
    commit(next);
    toast(`${channel} nudge queued to borrower (simulated). ${verdict.message}`, "ok");
    return verdict;
  };

  const setOptOut = (caseId, v, actor = "Manager L2") => {
    const s = ref.current;
    let next = { ...s, cases: patchCase(s, caseId, (c) => ({ ...c, borrowerOptOut: v })) };
    next = withAudit(next, auditEntry(actor, v ? "BORROWER_OPTED_OUT" : "BORROWER_OPTED_IN", caseId, v ? "Borrower opted out of digital nudges (demo toggle)." : "Borrower opted back in."));
    commit(next);
  };

  // ---------- payments (simulated gateway + webhook) ----------
  function createPaymentLink(caseObj, actor = "Manager L2") {
    const s = ref.current;
    const link = { id: uid("link"), caseId: caseObj.id, loanAccountId: caseObj.loanAccountId, amount: amountDue(caseObj), status: "LINK_CREATED", ts: nowISO(), lastWebhook: null };
    let next = {
      ...s, links: [link, ...s.links],
      cases: patchCase(s, caseObj.id, (c) => ({ ...c, history: [...c.history, { id: uid("h"), ts: nowISO(), type: "SYSTEM", agentId: null, text: `Secure payment link created for ${formatINR0(link.amount)} (simulated gateway). Case is NOT paid until webhook confirms.` }] })),
    };
    next = withAudit(next, auditEntry(actor, "PAYMENT_LINK_CREATED", caseObj.id, `Payment link created for ${formatINR0(link.amount)}. Status remains unpaid pending webhook.`));
    commit(next);
    return link;
  }

  function payLink(linkId) {
    const s = ref.current;
    const link = s.links.find((l) => l.id === linkId);
    if (!link) return null;
    const webhook = { gatewayPaymentId: `pay_demo_${Math.random().toString(36).slice(2, 10)}`, caseId: link.caseId, amount: link.amount, event: "payment.captured" };
    webhook.signature = signWebhook(webhook, DEMO_SECRET);
    const res = confirmPayment(s.payments, webhook, link.amount, DEMO_SECRET);
    if (!res.ok) { toast("Webhook rejected — case NOT marked paid.", "err"); return { ok: false, webhook }; }
    const paidCase = (c) => ({
      ...c, status: "PAID_CONFIRMED", version: c.version + 1,
      promises: (c.promises || []).map((p) => p.status === "OPEN" ? { ...p, status: "KEPT" } : p),
      history: [...c.history, { id: uid("h"), ts: nowISO(), type: "PAYMENT", agentId: null, text: `Payment confirmed via webhook (${res.record.gatewayPaymentId}) · Receipt ${res.record.receiptId}` }],
    });
    let next = {
      ...s,
      payments: res.payments,
      links: s.links.map((l) => l.id === linkId ? { ...l, status: "PAID_CONFIRMED", lastWebhook: webhook, receiptId: res.record.receiptId } : l),
      cases: patchCase(s, link.caseId, paidCase),
    };
    next = withAudit(next, auditEntry("GATEWAY_WEBHOOK", "PAYMENT_CONFIRMED", link.caseId, `Verified webhook ${webhook.gatewayPaymentId} · ${formatINR0(link.amount)} · Receipt ${res.record.receiptId}. Prior OPEN promises marked KEPT.`));
    commit(next);
    return { ok: true, record: res.record, webhook };
  }

  function replayWebhook(linkId) {
    const s = ref.current;
    const link = s.links.find((l) => l.id === linkId);
    if (!link?.lastWebhook) return;
    const res = confirmPayment(s.payments, link.lastWebhook, link.amount, DEMO_SECRET);
    let next = withAudit(s, auditEntry("GATEWAY_WEBHOOK", res.duplicate ? "WEBHOOK_REPLAY_IGNORED" : "WEBHOOK_REPLAY", link.caseId, res.duplicate ? `Duplicate webhook ${link.lastWebhook.gatewayPaymentId} ignored — no double posting.` : "Replay processed."));
    commit(next);
    toast(res.duplicate ? "Webhook replay ignored — payment already posted once (idempotent)." : "Replay processed.", res.duplicate ? "info" : "ok");
  }

  function failPayment(linkId) {
    const s = ref.current;
    const link = s.links.find((l) => l.id === linkId);
    let next = { ...s, links: s.links.map((l) => l.id === linkId ? { ...l, status: "FAILED" } : l) };
    next = withAudit(next, auditEntry("GATEWAY", "PAYMENT_FAILED", link?.caseId, "Borrower payment attempt failed/declined. Case unchanged (not paid)."));
    commit(next);
    toast("Payment failed — case remains unpaid. No status change.", "warn");
  }

  const setMyAgent = (agentId) => commit({ ...ref.current, myAgentId: agentId });

  const resetDemo = (actor = "Manager L2") => {
    try { localStorage.removeItem(LS_KEY); } catch { /* ignore */ }
    const fresh = hydrateBrokenPromises({ rules: DEFAULT_RULES, ...buildSeed() });
    commit(fresh);
    toast("Demo data reset to the seeded synthetic portfolio.", "ok");
    void actor;
  };

  return {
    state, toasts, toast,
    actions: {
      logCall, checkInVisit, addNote, setOutcome, setOnline, syncOutbox,
      ingestCSVText, reassign, sendNudge, setOptOut,
      createPaymentLink, payLink, replayWebhook, failPayment, setMyAgent, resetDemo,
    },
  };
}

function formatINR0(n) { return "₹" + Number(n || 0).toLocaleString("en-IN"); }
function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
