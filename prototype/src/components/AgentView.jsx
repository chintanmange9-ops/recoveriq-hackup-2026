import { prioritySort } from "../core.js";
import { BandChip, StatusChip, formatINR, EmptyState } from "./common.jsx";
import { amountDue } from "../store.js";

export function CaseRow({ c, onOpen, agents }) {
  const agent = agents?.find((a) => a.id === c.assignedAgentId);
  return (
    <button className="case-row" onClick={() => onOpen(c.id)}>
      <div className="case-row-main">
        <div className="row wrap">
          <BandChip band={c.band} />
          <strong>{c.borrowerName}</strong>
          <span className="muted">{c.city} · {c.pincode}</span>
        </div>
        <p className="muted small">
          {c.loanAccountId} · DPD {c.dpd} ({c.bucket}) · {c.missedEmis} missed · Due {formatINR(amountDue(c))}
          {agent ? ` · ${agent.name}` : " · unassigned"}
        </p>
        <div className="reason-chips">
          {(c.scoreReasons || []).slice(0, 3).map((r, i) => <span key={i} className="mini-chip">{r.label} {r.points > 0 ? `+${r.points}` : r.points}</span>)}
        </div>
      </div>
      <div className="case-row-side">
        <span className="score-big">{c.score}</span>
        <StatusChip status={c.status} />
      </div>
    </button>
  );
}

export default function AgentView({ state, actions, onOpenCase }) {
  const me = state.agents.find((a) => a.id === state.myAgentId) || state.agents[0];
  const todayStr = new Date().toDateString();
  const mine = prioritySort(state.cases.filter((c) => c.assignedAgentId === me?.id && c.status !== "PAID_CONFIRMED"));
  const digitalNearby = prioritySort(state.cases.filter((c) =>
    c.status === "DIGITAL_TRACK" && (me?.pincodes || []).includes(String(c.pincode))));
  const visitedToday = state.cases.reduce((s, c) => s + (c.history || []).filter((h) => h.type === "VISIT" && h.agentId === me?.id && new Date(h.ts).toDateString() === todayStr).length, 0);
  const pendingMine = state.outbox.filter((o) => o.status === "QUEUED").length;

  return (
    <div>
      <div className="view-head">
        <div>
          <h2>Field agent worklist</h2>
          <p className="muted">Prioritised by risk band → score → amount at risk. Open a case to check in, capture the borrower's words, or record a promise.</p>
        </div>
        <label className="agent-picker">
          You are
          <select value={state.myAgentId} onChange={(e) => actions.setMyAgent(e.target.value)}>
            {state.agents.map((a) => <option key={a.id} value={a.id}>{a.name}{a.senior ? " (senior)" : ""} — {a.pincodes.join(", ")}</option>)}
          </select>
        </label>
      </div>

      <div className="stat-grid">
        <div className="stat"><span>My open cases</span><b>{mine.length}</b></div>
        <div className="stat"><span>High priority</span><b>{mine.filter((c) => c.band === "HIGH").length}</b></div>
        <div className="stat"><span>Visits today (GPS)</span><b>{visitedToday}</b></div>
        <div className="stat"><span>Queued offline</span><b>{pendingMine}</b><small>syncs on reconnect</small></div>
      </div>

      <h3 className="section-title">My field queue ({mine.length})</h3>
      {mine.length === 0
        ? <EmptyState title="Queue clear" body="No assigned open cases for this agent. Switch agent above or load more cases from the Manager intake." />
        : <div className="case-list">{mine.map((c) => <CaseRow key={c.id} c={c} onOpen={onOpenCase} agents={state.agents} />)}</div>}

      <h3 className="section-title">Digital track in my pin codes ({digitalNearby.length})</h3>
      <p className="muted small">Low-risk cases routed to self-cure — open one to send a nudge or payment link before spending a field visit.</p>
      {digitalNearby.length === 0
        ? <EmptyState title="Nothing nearby" body="No digital-track cases in this agent's pin codes." />
        : <div className="case-list">{digitalNearby.map((c) => <CaseRow key={c.id} c={c} onOpen={onOpenCase} agents={state.agents} />)}</div>}
    </div>
  );
}
