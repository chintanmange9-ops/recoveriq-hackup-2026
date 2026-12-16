// Deterministic synthetic portfolio: 150 accounts across Riwa's 6 hub cities.
// Clearly demo data — no real borrower information.
import { createCaseFromRow, applyScore, channelFor, allocateCase, sentimentClassify, formatINR } from "./core.js";

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CITIES = [
  { city: "Lucknow", pincodes: ["226001", "226002", "226010", "226016"], weight: 34, moodBias: 0.18 },
  { city: "Kanpur", pincodes: ["208001", "208002", "208011"], weight: 26, moodBias: 0.08 },
  { city: "Noida", pincodes: ["201301", "201304", "201309"], weight: 24, moodBias: 0.12 },
  { city: "Prayagraj", pincodes: ["211001", "211002", "211003"], weight: 22, moodBias: 0.02 },
  { city: "Gorakhpur", pincodes: ["273001", "273002"], weight: 22, moodBias: -0.22 },
  { city: "Varanasi", pincodes: ["221001", "221002"], weight: 22, moodBias: 0.10 },
];

export const AGENTS = [
  { id: "AGT-01", name: "Rajesh Verma", senior: true, pincodes: ["226001", "226010"], recoveryRate: 0.72 },
  { id: "AGT-02", name: "Amit Singh", senior: true, pincodes: ["208001", "208011"], recoveryRate: 0.68 },
  { id: "AGT-03", name: "Priya Yadav", senior: true, pincodes: ["226002", "226016"], recoveryRate: 0.81 },
  { id: "AGT-04", name: "Rohit Kumar", senior: false, pincodes: ["201301", "201304", "201309"], recoveryRate: 0.64 },
  { id: "AGT-05", name: "Sneha Gupta", senior: false, pincodes: ["211001", "211002", "211003"], recoveryRate: 0.77 },
  { id: "AGT-06", name: "Vikash Chauhan", senior: false, pincodes: ["273001", "273002", "221001"], recoveryRate: 0.59 },
];

const FIRST = ["Ramesh", "Sunita", "Mohd", "Kavita", "Arjun", "Geeta", "Rakesh", "Anita", "Vijay", "Meena", "Sanjay", "Pooja", "Deepak", "Rekha", "Manoj", "Savita", "Ajay", "Nisha", "Rahul", "Kamla", "Surendra", "Babli", "Imran", "Shanti"];
const LAST = ["Kumar", "Devi", "Ali", "Sharma", "Patel", "Gupta", "Yadav", "Singh", "Khan", "Verma", "Maurya", "Pal", "Chaurasia", "Tripathi", "Mishra", "Rathore"];
const PRODUCTS = [
  { name: "Personal Loan", emi: [3000, 9000] },
  { name: "Microfinance", emi: [1200, 3200] },
  { name: "Consumer Durable", emi: [1500, 5500] },
  { name: "MSME Working Capital", emi: [6000, 18000] },
];

const POS_NOTES = [
  "Salary 28 ko aayegi, pay kar dunga usi din",
  "Will pay on the promised date, salary coming this week",
  "Paisa aa gaya hai, kal payment kar dunga",
  "Ready to pay — paying today via link",
  "Promise karta hun, next week dunga poora",
];
const NEG_NOTES = [
  "Job loss ho gaya hai, paisa nahi hai abhi",
  "Hospital mein bharti tha, no income this month",
  "Dhandha band hai, cannot pay right now",
  "Salary nahi aayi, bahut pareshani hai",
  "Shop closed since last month, no money",
];
const NEU_NOTES = [
  "Phone switched off when visited, neighbour said out of town",
  "Asked for statement copy, will revert",
  "Address confirmed, borrower at workplace till evening",
];

function isoDaysFromToday(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}
function tsDaysAgo(days, hour = 11) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

export function buildSeed(now = new Date()) {
  const rnd = mulberry32(20261216);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const bag = CITIES.flatMap((c) => Array(c.weight).fill(c));

  const agents = AGENTS.map((a) => ({ ...a, openCases: 0 }));
  const cases = [];
  const payments = [];

  for (let i = 0; i < bag.length; i++) {
    const hub = bag[i];
    const seg = rnd();
    const dpd = seg < 0.20 ? Math.floor(rnd() * 8) + 1
      : seg < 0.45 ? 8 + Math.floor(rnd() * 23)
      : seg < 0.70 ? 31 + Math.floor(rnd() * 30)
      : seg < 0.90 ? 61 + Math.floor(rnd() * 30)
      : 91 + Math.floor(rnd() * 30);
    const product = pick(PRODUCTS);
    const emi = Math.round((product.emi[0] + rnd() * (product.emi[1] - product.emi[0])) / 100) * 100;
    const missedEmis = dpd <= 7 ? Math.floor(rnd() * 2)
      : dpd <= 30 ? 1 + Math.floor(rnd() * 2)
      : dpd <= 60 ? 1 + Math.floor(rnd() * 3)
      : dpd <= 90 ? 2 + Math.floor(rnd() * 3)
      : 3 + Math.floor(rnd() * 4);
    const outstanding = emi * (missedEmis + 1 + Math.floor(rnd() * 6));
    const lastPayAgo = dpd + 12 + Math.floor(rnd() * 60);
    const row = {
      loan_account_id: `${hub.city.slice(0, 2).toUpperCase()}-${1001 + i}`,
      borrower_name: `${pick(FIRST)} ${pick(LAST)}`,
      phone: `98${String(10000000 + Math.floor(rnd() * 89999999))}`,
      city: hub.city, state: "Uttar Pradesh",
      pincode: pick(hub.pincodes), product: product.name,
      outstanding_amount: outstanding, emi_amount: emi,
      due_date: isoDaysFromToday(dpd), dpd, missed_emis: missedEmis,
      last_payment_date: missedEmis >= 5 && rnd() < 0.4 ? null : isoDaysFromToday(lastPayAgo),
      engaged: rnd() < 0.3 && dpd < 60,
      selfCureHistory: rnd() < 0.15,
    };
    let c = createCaseFromRow(row, now);
    c = applyScore(c);
    const ch = channelFor(c);
    c.channel = ch.channel;
    c.nextAction = ch.action;

    if (ch.channel === "FIELD") {
      const alloc = allocateCase(c, agents);
      if (alloc) {
        c.assignedAgentId = alloc.agentId;
        c.assignmentRationale = alloc.rationale;
        c.status = "ASSIGNED";
        const ag = agents.find((a) => a.id === alloc.agentId);
        if (ag) ag.openCases++;
      }
    } else {
      c.status = "DIGITAL_TRACK";
    }

    // Seeded history (past calls/visits) for realism
    if (rnd() < 0.45 && c.assignedAgentId) {
      c.history.push({ id: `h-${c.id}-1`, ts: tsDaysAgo(2 + Math.floor(rnd() * 9)), type: "CALL", agentId: c.assignedAgentId, text: "Spoke to borrower; reminded of due amount." });
    }
    if (rnd() < 0.3 && c.assignedAgentId) {
      c.history.push({ id: `h-${c.id}-2`, ts: tsDaysAgo(3 + Math.floor(rnd() * 12), 12), type: "VISIT", agentId: c.assignedAgentId, text: "Visited; borrower not available, family member informed.", gps: { lat: 26.85, lng: 80.91, source: "device" } });
    }

    // Borrower notes + sentiment (city mood bias)
    if (rnd() < 0.38) {
      const roll = rnd();
      const text = roll < 0.5 + hub.moodBias ? pick(POS_NOTES) : roll < 0.82 + hub.moodBias ? pick(NEU_NOTES) : pick(NEG_NOTES);
      const s = sentimentClassify(text);
      c.notes.push({ id: `n-${c.id}-1`, ts: tsDaysAgo(1 + Math.floor(rnd() * 6), 13), text, lang: "hi-IN", source: "VOICE", agentId: c.assignedAgentId || agents[0].id, sentiment: s.label });
      c.sentiment = s.label;
      c.history.push({ id: `h-${c.id}-3`, ts: c.notes[0].ts, type: "NOTE", agentId: c.notes[0].agentId, text: `Borrower note: "${text}"` });
    }

    // Promises: mostly kept (leaderboard realism), a few open, one past-due open (will flag broken)
    const pr = rnd();
    if (pr < 0.16) c.promises.push({ id: `p-${c.id}-k`, date: isoDaysFromToday(-4), amount: emi, status: "KEPT" });
    c.version = 1;
    cases.push(c);
  }

  // Showcase records for the demo narrative
  const byStatus = (list) => list.filter((c) => c.status === "ASSIGNED");
  const assigned = byStatus(cases);
  const brokenTarget = assigned.find((c) => c.dpd >= 61) || assigned[0];
  if (brokenTarget) {
    brokenTarget.promises.push({ id: `p-${brokenTarget.id}-b1`, date: isoDaysFromToday(2), amount: brokenTarget.emi, status: "OPEN" }); // past-due OPEN -> detected BROKEN on hydrate
  }
  const futurePtp = assigned.find((c) => c.id !== brokenTarget?.id && c.dpd >= 31) || assigned[1];
  if (futurePtp) futurePtp.promises.push({ id: `p-${futurePtp.id}-f1`, date: isoDaysFromToday(-3), amount: futurePtp.emi, status: "OPEN" });
  const dispute = assigned.find((c) => c.dpd >= 40 && c.id !== brokenTarget?.id);
  if (dispute) { dispute.status = "DISPUTED"; dispute.disputeOwner = "Legal Desk"; }
  const dispute2 = cases.find((c) => c.status === "DIGITAL_TRACK" && c.dpd >= 31);
  if (dispute2) { dispute2.status = "DISPUTED"; dispute2.disputeOwner = "Collections L2"; }

  // Pre-confirmed payments so dashboards/leaderboard are alive (still computed from data).
  // Stride-picked across the digital pool so all 6 hub cities are represented.
  const digitalPool = cases.filter((c) => c.status === "DIGITAL_TRACK");
  const paidPool = digitalPool.filter((_, idx) => idx % Math.max(1, Math.floor(digitalPool.length / 18)) === 0).slice(0, 18);
  for (const c of paidPool) {
    const amount = Math.min(c.outstanding, c.emi * Math.max(1, c.missedEmis));
    c.status = "PAID_CONFIRMED";
    // Attribute revenue to the pin-code agent for leaderboard realism (assigned now, post-payment)
    const alloc = allocateCase(applyScore(c), agents.map((a) => ({ ...a, openCases: 0 })));
    if (alloc) c.assignedAgentId = alloc.agentId;
    payments.push({ gatewayPaymentId: `pay_seed_${c.loanAccountId}`, caseId: c.id, amount, status: "PAID_CONFIRMED", receiptId: `RCPT-pay_seed_${c.loanAccountId}`, ts: tsDaysAgo(2, 10) });
  }

  // Re-score everything after showcase mutations
  const rescored = cases.map((c) => {
    const s = applyScore(c);
    return { ...s, channel: c.channel, nextAction: c.nextAction, assignedAgentId: c.assignedAgentId, status: c.status, disputeOwner: c.disputeOwner };
  });

  return {
    cases: rescored,
    agents: AGENTS.map((a) => ({ ...a })),
    payments,
    nudges: [],
    links: [],
    audit: [{ id: "audit-seed", ts: new Date().toISOString(), actor: "SYSTEM", action: "SEED_LOADED", caseId: null, detail: `Synthetic demo portfolio loaded: ${rescored.length} cases across 6 hub cities (labelled demo data, no real borrowers).` }],
    outbox: [],
    online: true,
    myAgentId: "AGT-01",
    ingestedReports: [],
  };
}

export { formatINR };
