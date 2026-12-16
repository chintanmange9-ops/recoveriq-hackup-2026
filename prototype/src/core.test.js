// Run: npm test   (node --test src/core.test.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createCaseFromRow, ingestRows, scoreCase, applyScore, channelFor, prioritySort,
  allocateCase, canSendNudge, isWithinContactWindow, signWebhook, confirmPayment,
  sentimentClassify, aggregateSentiment, findBrokenPromises, computeMetrics, bucketForDPD,
} from "./core.js";

const row = (over = {}) => ({
  loan_account_id: "LK-1", borrower_name: "Test Borrower", phone: "9000000001",
  city: "Lucknow", state: "Uttar Pradesh", pincode: "226001", product: "Personal Loan",
  outstanding_amount: 24000, emi_amount: 4000, due_date: "2026-11-01", missed_emis: 1,
  ...over,
});

test("buckets follow RBI SMA taxonomy", () => {
  assert.equal(bucketForDPD(10), "SMA-0");
  assert.equal(bucketForDPD(45), "SMA-1");
  assert.equal(bucketForDPD(75), "SMA-2");
  assert.equal(bucketForDPD(120), "NPA");
});

test("ingest dedups: one case per loan account, batch duplicates skipped, later batch updates", () => {
  const first = ingestRows([], [row(), row({ borrower_name: "Dup" }), row({ loan_account_id: "LK-2" })]);
  assert.equal(first.cases.length, 2);
  assert.equal(first.report.added, 2);
  assert.equal(first.report.duplicatesSkipped, 1);
  const second = ingestRows(first.cases, [row({ outstanding_amount: 20000 })]);
  assert.equal(second.cases.length, 2);
  assert.equal(second.report.updated, 1);
  assert.equal(second.cases.find((c) => c.loanAccountId === "LK-1").outstanding, 20000);
});

test("scoring is explainable: high-DPD + missed EMIs + broken PTP scores HIGH with reason codes", () => {
  const c = createCaseFromRow(row({ dpd: 74, missed_emis: 4, outstanding_amount: 24000, emi_amount: 4000 }));
  c.promises = [{ id: "p1", date: "2026-01-01", amount: 4000, status: "BROKEN" }];
  const s = scoreCase(c); // 30 (DPD) + 25 (missed) + 10 (ratio) + 8 (broken PTP) = 73
  assert.equal(s.band, "HIGH");
  assert.equal(s.score, 73);
  assert.ok(s.reasons.some((r) => r.code === "DPD_61_90"));
  assert.ok(s.reasons.some((r) => r.code === "MISSED_EMIS"));
  assert.ok(s.reasons.some((r) => r.code === "PTP_BROKEN"));
});

test("channel decision: high-risk -> FIELD, low-risk -> DIGITAL", () => {
  const hi = applyScore(createCaseFromRow(row({ dpd: 80, missed_emis: 4 })));
  const lo = applyScore(createCaseFromRow(row({ dpd: 5, missed_emis: 1, outstanding_amount: 4000, emi_amount: 4000 })));
  assert.equal(channelFor(hi).channel, "FIELD");
  assert.equal(channelFor(lo).channel, "DIGITAL");
});

test("prioritySort puts HIGH band first", () => {
  const lo = applyScore(createCaseFromRow(row({ loan_account_id: "A", dpd: 3 })));
  const hi = applyScore(createCaseFromRow(row({ loan_account_id: "B", dpd: 85, missed_emis: 5 })));
  assert.equal(prioritySort([lo, hi])[0].loanAccountId, "B");
});

test("allocation prefers pin-code match and senior for high-DPD", () => {
  const c = applyScore(createCaseFromRow(row({ dpd: 70, missed_emis: 3, pincode: "226001" })));
  const agents = [
    { id: "junior-nearby", name: "J", pincodes: ["226001"], senior: false, recoveryRate: 0.9, openCases: 2 },
    { id: "senior-nearby", name: "S", pincodes: ["226001"], senior: true, recoveryRate: 0.7, openCases: 10 },
    { id: "far", name: "F", pincodes: ["208001"], senior: true, recoveryRate: 0.95, openCases: 0 },
  ];
  const pick = allocateCase(c, agents);
  assert.equal(pick.agentId, "senior-nearby");
  assert.ok(pick.rationale.length >= 2);
});

test("quiet hours: 07:30 IST blocked, 09:30 IST allowed (08:00-19:00 window)", () => {
  const blocked = new Date("2026-01-01T02:00:00Z"); // 07:30 IST
  const allowed = new Date("2026-01-01T04:00:00Z"); // 09:30 IST
  assert.equal(isWithinContactWindow(blocked), false);
  assert.equal(isWithinContactWindow(allowed), true);
  const r = canSendNudge({ log: [], caseId: "CASE-LK-1", channel: "WhatsApp", now: blocked });
  assert.equal(r.allowed, false);
  assert.equal(r.reasonCode, "QUIET_HOURS");
});

test("frequency caps: 1/day all channels, 3/channel/7d", () => {
  const now = new Date("2026-01-01T04:00:00Z");
  const log1 = [{ caseId: "C1", channel: "WhatsApp", ts: new Date(now - 3600000).toISOString() }];
  assert.equal(canSendNudge({ log: log1, caseId: "C1", channel: "SMS", now }).reasonCode, "CAP_DAY");
  const old = (h) => new Date(now - h * 3600000).toISOString();
  const log3 = [1, 2, 3].map((d) => ({ caseId: "C2", channel: "WhatsApp", ts: old(d * 26) }));
  assert.equal(canSendNudge({ log: log3, caseId: "C2", channel: "WhatsApp", now }).reasonCode, "CAP_CHANNEL_7D");
});

test("webhook: PAID only on verified signature; replay is idempotent; bad signature rejected", () => {
  const secret = "demo_secret";
  const wh = { gatewayPaymentId: "pay_1", caseId: "CASE-LK-1", amount: 6000, event: "payment.captured" };
  wh.signature = signWebhook(wh, secret);
  const r1 = confirmPayment([], wh, 6000, secret);
  assert.equal(r1.ok, true);
  assert.equal(r1.payments.length, 1);
  const r2 = confirmPayment(r1.payments, wh, 6000, secret); // replay
  assert.equal(r2.duplicate, true);
  assert.equal(r2.payments.length, 1); // no double posting
  const bad = { ...wh, gatewayPaymentId: "pay_2", signature: "deadbeef" };
  assert.equal(confirmPayment([], bad, 6000, secret).ok, false);
  const wrongAmt = { ...wh, gatewayPaymentId: "pay_3" };
  wrongAmt.signature = signWebhook(wrongAmt, secret);
  assert.equal(confirmPayment([], wrongAmt, 9999, secret).reason, "AMOUNT_MISMATCH");
});

test("sentiment: Hinglish positive vs negative notes classify correctly; aggregation by city", () => {
  assert.equal(sentimentClassify("Salary 28 ko aayegi, pay kar dunga").label, "POSITIVE");
  assert.equal(sentimentClassify("Job loss ho gaya, paisa nahi hai").label, "NEGATIVE");
  const cases = [
    { city: "Lucknow", sentiment: "POSITIVE" }, { city: "Lucknow", sentiment: "POSITIVE" },
    { city: "Gorakhpur", sentiment: "NEGATIVE" }, { city: "Gorakhpur", sentiment: "NEGATIVE" },
  ];
  const agg = aggregateSentiment(cases);
  assert.equal(agg.byCity.find((x) => x.city === "Lucknow").posPct, 100);
  assert.equal(agg.byCity.find((x) => x.city === "Gorakhpur").mood, "NEGATIVE");
});

test("broken promises: past-due OPEN promises detected, future ones not", () => {
  const cases = [{ id: "C1", promises: [
    { id: "p1", date: "2026-01-01", status: "OPEN" },
    { id: "p2", date: "2026-02-01", status: "OPEN" },
    { id: "p3", date: "2026-01-01", status: "KEPT" },
  ]}];
  const found = findBrokenPromises(cases, new Date("2026-01-15T00:00:00Z"));
  assert.deepEqual(found.map((f) => f.promiseId), ["p1"]);
});

test("metrics & leaderboard computed from data (no fabricated rankings)", () => {
  const cases = [
    { id: "C1", loanAccountId: "L1", dpd: 10, outstanding: 10000, status: "PAID_CONFIRMED", assignedAgentId: "a1", band: "LOW", score: 10, promises: [{ status: "KEPT" }], history: [{ type: "VISIT", agentId: "a1" }] },
    { id: "C2", loanAccountId: "L2", dpd: 70, outstanding: 20000, status: "ASSIGNED", assignedAgentId: "a1", band: "HIGH", score: 80, promises: [], history: [] },
  ];
  const agents = [{ id: "a1", name: "Agent One" }, { id: "a2", name: "Idle Agent" }];
  const payments = [{ gatewayPaymentId: "pay_1", caseId: "C1", amount: 10000, status: "PAID_CONFIRMED" }];
  const m = computeMetrics(cases, agents, payments, { agentCostTotal: 5000 });
  assert.equal(m.recoveredAmount, 10000);
  assert.equal(m.paidCases, 1);
  assert.equal(m.leaderboard[0].name, "Agent One");
  assert.equal(m.leaderboard[0].recovered, 10000);
  assert.equal(m.leaderboard[1].recovered, 0);
});

test("createCaseFromRow rejects rows without loan account id", () => {
  assert.equal(createCaseFromRow({ borrower_name: "No Id" }), null);
});
