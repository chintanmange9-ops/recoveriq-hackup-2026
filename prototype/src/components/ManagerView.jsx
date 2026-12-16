import { useEffect, useMemo, useRef, useState } from "react";
import { prioritySort } from "../core.js";
import { BandChip, StatusChip, EmptyState } from "./common.jsx";
import { CaseRow } from "./AgentView.jsx";

function daysAgoISO(n) { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }

function sampleCSV() {
  const head = "loan_account_id,borrower_name,phone,city,state,pincode,product,outstanding_amount,emi_amount,due_date,missed_emis";
  const rows = [
    `NEW-9001,Demo Borrower One,9811111111,Lucknow,Uttar Pradesh,226001,Personal Loan,18000,6000,${daysAgoISO(6)},1`,
    `NEW-9002,Demo Borrower Two,9822222222,Kanpur,Uttar Pradesh,208001,Microfinance,9500,1900,${daysAgoISO(52)},2`,
    `NEW-9001,Duplicate Row Same Account,9811111111,Lucknow,Uttar Pradesh,226001,Personal Loan,18000,6000,${daysAgoISO(6)},1`,
    `LU-1001,Updated Existing Account,9833333333,Lucknow,Uttar Pradesh,226001,Personal Loan,21000,7000,${daysAgoISO(20)},2`,
  ];
  return [head, ...rows].join("\n");
}

function IstClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 20000); return () => clearInterval(t); }, []);
  const ist = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true, day: "numeric", month: "short" }).format(now);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).formatToParts(now).find((p) => p.type === "hour").value);
  const open = hour >= 8 && hour < 19;
  return (
    <span className="ist-clock">
      IST {ist} · RBI contact window {open ? <b className="ok-text">OPEN (08:00–19:00)</b> : <b className="warn-text">CLOSED — nudges blocked</b>}
    </span>
  );
}

export default function ManagerView({ state, actions, onOpenCase, notify }) {
  const [csvText, setCsvText] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const fileRef = useRef(null);

  const escalations = useMemo(() => state.cases.filter((c) =>
    c.status === "ESCALATED" || c.status === "DISPUTED" || (c.promises || []).some((p) => p.status === "BROKEN")), [state.cases]);

  const pool = useMemo(() => {
    let list = prioritySort(state.cases.filter((c) => c.status !== "PAID_CONFIRMED"));
    if (filter === "HIGH") list = list.filter((c) => c.band === "HIGH");
    else if (filter === "FIELD") list = list.filter((c) => c.channel === "FIELD");
    else if (filter === "DIGITAL") list = list.filter((c) => c.channel === "DIGITAL");
    else if (filter === "UNASSIGNED") list = list.filter((c) => !c.assignedAgentId);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((c) => `${c.borrowerName} ${c.loanAccountId} ${c.city} ${c.pincode}`.toLowerCase().includes(q));
    }
    return list;
  }, [state.cases, filter, search]);

  const agentStats = state.agents.map((a) => {
    const mine = state.cases.filter((c) => c.assignedAgentId === a.id);
    return {
      ...a,
      open: mine.filter((c) => c.status !== "PAID_CONFIRMED").length,
      high: mine.filter((c) => c.band === "HIGH" && c.status !== "PAID_CONFIRMED").length,
      paid: mine.filter((c) => c.status === "PAID_CONFIRMED").length,
    };
  });

  const ingest = (text) => { if (text?.trim()) actions.ingestCSVText(text); };
  const downloadSample = () => {
    const blob = new Blob([sampleCSV()], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "recoveriq_sample_intake.csv"; a.click();
    URL.revokeObjectURL(url);
    notify("Sample CSV downloaded — it includes a duplicate row and an existing account to demo dedup.", "info");
  };

  const lastReport = state.ingestedReports?.[0];
  const conflicts = state.outbox.filter((o) => o.status === "CONFLICT");

  return (
    <div>
      <div className="view-head">
        <div>
          <h2>Manager — intake, allocation & escalations</h2>
          <p className="muted">Upload an overdue dump: dedup to one case per account, explainable scores, channel routing, pin-code allocation.</p>
        </div>
        <IstClock />
      </div>

      <div className="stat-grid">
        <div className="stat"><span>Open cases</span><b>{state.cases.filter((c) => c.status !== "PAID_CONFIRMED").length}</b></div>
        <div className="stat"><span>Escalations / disputes</span><b>{escalations.length}</b></div>
        <div className="stat"><span>Digital track</span><b>{state.cases.filter((c) => c.status === "DIGITAL_TRACK").length}</b></div>
        <div className="stat"><span>Sync conflicts</span><b>{conflicts.length}</b><small>offline vs paid</small></div>
      </div>

      <section className="card">
        <h3>1 · Case intake (CSV)</h3>
        <p className="muted small">Columns: <code>loan_account_id, borrower_name, phone, city, state, pincode, product, outstanding_amount, emi_amount, due_date, missed_emis</code>. Re-uploading never duplicates a case.</p>
        <div className="row wrap">
          <button className="btn" onClick={() => fileRef.current?.click()}>Choose CSV file</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) ingest(await f.text());
            e.target.value = "";
          }} />
          <button className="btn ghost" onClick={downloadSample}>Download sample CSV</button>
        </div>
        <textarea value={csvText} onChange={(e) => setCsvText(e.target.value)} rows={4} placeholder="…or paste CSV here (header row + accounts)" />
        <button className="btn primary" disabled={!csvText.trim()} onClick={() => ingest(csvText)}>Ingest pasted CSV</button>
        {lastReport && (
          <p className="report-line">Last intake: <b>{lastReport.added} added</b> · {lastReport.updated} updated · {lastReport.duplicatesSkipped} duplicates skipped · {lastReport.invalidSkipped} invalid</p>
        )}
      </section>

      <section className="card">
        <h3>2 · Allocation board</h3>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Agent</th><th>Pins</th><th>Open</th><th>High</th><th>Paid</th><th>Type</th></tr></thead>
            <tbody>
              {agentStats.map((a) => (
                <tr key={a.id}><td><b>{a.name}</b></td><td>{a.pincodes.join(", ")}</td><td>{a.open}</td><td>{a.high}</td><td>{a.paid}</td><td>{a.senior ? "Senior" : "Field"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Auto-allocation: pin-code match → seniority for high-DPD → recovery performance → workload balance. Open any case below to reassign.</p>
      </section>

      <section className="card">
        <h3>3 · Escalations & disputes ({escalations.length})</h3>
        {escalations.length === 0
          ? <EmptyState title="No escalations" body="Broken promises auto-escalate here; disputes route to their owner with the case." />
          : <div className="case-list">{prioritySort(escalations).slice(0, 8).map((c) => <CaseRow key={c.id} c={c} onOpen={onOpenCase} agents={state.agents} />)}</div>}
        {conflicts.length > 0 && (
          <div className="conflict-box">
            <b>Offline sync conflicts:</b> {conflicts.map((o) => `${o.label} on ${o.caseId}`).join("; ")} — discarded safely because the case was already paid-confirmed.
          </div>
        )}
      </section>

      <section className="card">
        <h3>4 · Case pool</h3>
        <div className="row wrap">
          {["ALL", "HIGH", "FIELD", "DIGITAL", "UNASSIGNED"].map((f) => (
            <button key={f} className={`btn small ${filter === f ? "primary" : ""}`} onClick={() => setFilter(f)}>{f === "ALL" ? "All" : f === "HIGH" ? "High risk" : f === "FIELD" ? "Field track" : f === "DIGITAL" ? "Digital track" : "Unassigned"}</button>
          ))}
          <input className="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name / account / city / pin" />
        </div>
        <p className="muted small">Showing {Math.min(pool.length, 40)} of {pool.length} open cases, priority order.</p>
        {pool.length === 0
          ? <EmptyState title="No cases match" body="Try another filter or ingest a new CSV above." />
          : <div className="case-list">{pool.slice(0, 40).map((c) => <CaseRow key={c.id} c={c} onOpen={onOpenCase} agents={state.agents} />)}</div>}
      </section>

      <p className="muted small">Band guide: <BandChip band="HIGH" /> field-first · <BandChip band="MEDIUM" /> call, then nudge · <BandChip band="LOW" /> digital self-cure. Nudge caps: max 1/day/case, 3/channel/7 days, 08:00–19:00 IST — enforced in <code>core.js</code>, tested.</p>
    </div>
  );
}
