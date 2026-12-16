import { useState } from "react";
import { BandChip, StatusChip, SentimentChip, ScoreReasons, formatINR, maskPhone, fmtDateTime, fmtDate } from "./common.jsx";
import { amountDue } from "../store.js";

const CITY_COORDS = {
  Lucknow: [26.8467, 80.9462], Kanpur: [26.4499, 80.3319], Noida: [28.5708, 77.3261],
  Prayagraj: [25.4358, 81.8463], Gorakhpur: [26.7606, 83.3732], Varanasi: [25.3176, 82.9739],
};

export default function CaseDrawer({ caseObj, agents, mode, payments, online, actions, notify, onOpenPayment, onClose }) {
  const [noteText, setNoteText] = useState("");
  const [listening, setListening] = useState(false);
  const [callText, setCallText] = useState("");
  const [outcome, setOutcome] = useState("PTP");
  const [ptpDate, setPtpDate] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 3); return d.toISOString().slice(0, 10); });
  const [ptpAmount, setPtpAmount] = useState(() => amountDue(caseObj));
  const [disputeOwner, setDisputeOwner] = useState("Collections L2");
  const [nudgeChannel, setNudgeChannel] = useState("WhatsApp");
  const [override, setOverride] = useState(false);
  const [reassignTo, setReassignTo] = useState(caseObj.assignedAgentId || agents[0]?.id || "");
  const [gpsBusy, setGpsBusy] = useState(false);

  if (!caseObj) return null;
  const isAgent = mode === "agent";
  const assignedAgent = agents.find((a) => a.id === caseObj.assignedAgentId);
  const casePayments = payments.filter((p) => p.caseId === caseObj.id);
  const pendingCount = [...(caseObj.history || []), ...(caseObj.notes || [])].filter((x) => x.pendingSync).length;

  const handleGpsCheckin = () => {
    const fallback = () => {
      const [lat, lng] = CITY_COORDS[caseObj.city] || [26.8467, 80.9462];
      actions.checkInVisit(caseObj.id, { lat: lat + (Math.random() - 0.5) * 0.01, lng: lng + (Math.random() - 0.5) * 0.01, source: "mock" });
      notify(`GPS permission unavailable — mock check-in recorded for ${caseObj.city}.`, "warn");
    };
    if (!navigator.geolocation) { fallback(); return; }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setGpsBusy(false); actions.checkInVisit(caseObj.id, { lat: pos.coords.latitude, lng: pos.coords.longitude, source: "device" }); },
      () => { setGpsBusy(false); fallback(); },
      { timeout: 4000, maximumAge: 60000 }
    );
  };

  const handleVoice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { notify("Voice input needs Chrome/Edge (SpeechRecognition). Type the note instead — same record.", "warn"); return; }
    if (listening) { setListening(false); return; }
    const rec = new SR();
    rec.lang = "hi-IN"; rec.interimResults = true; rec.continuous = false;
    rec.onresult = (e) => {
      const transcript = [...e.results].map((r) => r[0].transcript).join(" ");
      setNoteText((prev) => (prev + " " + transcript).trim());
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); notify("Voice capture stopped (mic permission or network). Typed notes work identically.", "warn"); };
    rec.start();
    setListening(true);
    notify("Listening in Hindi (hi-IN)… speak the borrower's statement.", "info");
  };

  const submitOutcome = () => {
    if (outcome === "PTP") {
      if (!ptpDate) { notify("Pick a promise date.", "err"); return; }
      actions.setOutcome(caseObj.id, "PTP", { date: ptpDate, amount: ptpAmount });
      notify(`Promise-to-pay recorded for ${fmtDate(ptpDate)} — it will auto-escalate if broken.`, "ok");
    } else if (outcome === "DISPUTE") {
      actions.setOutcome(caseObj.id, "DISPUTE", { owner: disputeOwner });
      notify(`Dispute routed to ${disputeOwner}.`, "ok");
    } else if (outcome === "UNREACHABLE") {
      actions.setOutcome(caseObj.id, "UNREACHABLE");
      notify("Marked unreachable — stays in queue, score unchanged.", "info");
    } else {
      actions.setOutcome(caseObj.id, "ADDRESS_WRONG");
      notify("Flagged for manager address review.", "warn");
    }
  };

  const sendNudge = () => actions.sendNudge(caseObj, nudgeChannel, { override, actor: isAgent ? "Agent" : "Manager L2" });
  const createLink = () => {
    const link = actions.createPaymentLink(caseObj, isAgent ? "Agent" : "Manager L2");
    if (link) onOpenPayment(link.id);
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Case detail">
        <div className="drawer-head">
          <div>
            <p className="eyebrow">Case {caseObj.loanAccountId} · {caseObj.product}</p>
            <h3>{caseObj.borrowerName} <span className="muted">{maskPhone(caseObj.phone)}</span></h3>
            <div className="row wrap">
              <BandChip band={caseObj.band} /> <StatusChip status={caseObj.status} />
              <SentimentChip sentiment={caseObj.sentiment} />
              {caseObj.dataQuality === "ADDRESS_REVIEW" && <span className="chip warn">Address review</span>}
              {pendingCount > 0 && <span className="chip warn">{pendingCount} pending sync</span>}
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close case">×</button>
        </div>

        <div className="kv-grid">
          <div><span>Amount due</span><b>{formatINR(amountDue(caseObj))}</b></div>
          <div><span>Outstanding</span><b>{formatINR(caseObj.outstanding)}</b></div>
          <div><span>EMI · missed</span><b>₹{Number(caseObj.emi || 0).toLocaleString("en-IN")} · {caseObj.missedEmis}</b></div>
          <div><span>DPD · bucket</span><b>{caseObj.dpd} · {caseObj.bucket}</b></div>
          <div><span>City · pin</span><b>{caseObj.city} · {caseObj.pincode}</b></div>
          <div><span>Next action</span><b>{caseObj.nextAction?.replaceAll("_", " ") || "—"}</b></div>
          <div><span>Assigned</span><b>{assignedAgent ? assignedAgent.name : "Unassigned (digital track)"}</b></div>
          <div><span>Channel</span><b>{caseObj.channel || "—"}</b></div>
        </div>

        {caseObj.assignmentRationale?.length > 0 && (
          <p className="rationale">Allocation: {caseObj.assignmentRationale.join(" · ")}</p>
        )}

        <section className="drawer-sec">
          <h4>Why this score? <span className="muted">(rules v{caseObj.rulesVersion})</span></h4>
          <ScoreReasons reasons={caseObj.scoreReasons} score={caseObj.score} />
        </section>

        {isAgent && caseObj.status !== "PAID_CONFIRMED" && (
          <>
            <section className="drawer-sec">
              <h4>Field actions {online ? "" : <span className="chip warn">offline — will queue</span>}</h4>
              <div className="row wrap">
                <button className="btn" onClick={handleGpsCheckin} disabled={gpsBusy}>{gpsBusy ? "Locating…" : "📍 GPS visit check-in"}</button>
              </div>
              <div className="inline-form">
                <input value={callText} onChange={(e) => setCallText(e.target.value)} placeholder="Call summary (optional)" />
                <button className="btn" onClick={() => { actions.logCall(caseObj.id, callText || "Call attempted — spoke to borrower."); setCallText(""); }}>Log call</button>
              </div>
            </section>

            <section className="drawer-sec">
              <h4>Borrower note — in their own words</h4>
              <textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={3} placeholder="Reason for non-payment, promised date, circumstances… (Hindi/English)" />
              <div className="row">
                <button className={`btn ${listening ? "danger" : ""}`} onClick={handleVoice}>{listening ? "■ Stop listening" : "🎤 Voice note (hi-IN)"}</button>
                <button className="btn primary" disabled={!noteText.trim()} onClick={() => { actions.addNote(caseObj.id, noteText.trim(), listening ? "VOICE" : "TEXT"); setNoteText(""); }}>Save note to case</button>
              </div>
              <p className="muted small">Speech-to-text via browser SpeechRecognition (hi-IN). Production roadmap: Indic STT for Awadhi/Bhojpuri dialects.</p>
            </section>

            <section className="drawer-sec">
              <h4>Record outcome</h4>
              <div className="radio-row">
                {[["PTP", "Promise to pay"], ["DISPUTE", "Dispute"], ["UNREACHABLE", "Unreachable"], ["ADDRESS_WRONG", "Wrong address"]].map(([v, label]) => (
                  <label key={v} className={outcome === v ? "radio on" : "radio"}>
                    <input type="radio" name="outcome" checked={outcome === v} onChange={() => setOutcome(v)} /> {label}
                  </label>
                ))}
              </div>
              {outcome === "PTP" && (
                <div className="inline-form">
                  <input type="date" value={ptpDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setPtpDate(e.target.value)} aria-label="Promise date" />
                  <input type="number" value={ptpAmount} min="0" onChange={(e) => setPtpAmount(e.target.value)} aria-label="Promise amount" />
                </div>
              )}
              {outcome === "DISPUTE" && (
                <select value={disputeOwner} onChange={(e) => setDisputeOwner(e.target.value)} aria-label="Dispute owner">
                  <option>Collections L2</option><option>Legal Desk</option><option>Branch Manager</option>
                </select>
              )}
              <button className="btn primary" onClick={submitOutcome}>Save outcome</button>
            </section>
          </>
        )}

        {caseObj.status !== "PAID_CONFIRMED" && (
          <section className="drawer-sec">
            <h4>Digital engagement</h4>
            <div className="inline-form">
              <select value={nudgeChannel} onChange={(e) => setNudgeChannel(e.target.value)} aria-label="Nudge channel">
                <option>WhatsApp</option><option>SMS</option><option>Email</option>
              </select>
              <button className="btn" onClick={sendNudge}>Send {nudgeChannel} nudge (simulated)</button>
            </div>
            <label className="checkline">
              <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} />
              Quiet-hours demo override (audited) — only if RBI window blocks you right now
            </label>
            <div className="row">
              <button className="btn primary" onClick={createLink}>Create payment link & open borrower page</button>
            </div>
            <p className="muted small">Link creation never marks the case paid. Only a verified gateway webhook does.</p>
          </section>
        )}

        {!isAgent && (
          <section className="drawer-sec">
            <h4>Manager controls</h4>
            <div className="inline-form">
              <select value={reassignTo} onChange={(e) => setReassignTo(e.target.value)} aria-label="Reassign to">
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name}{a.senior ? " (senior)" : ""}</option>)}
              </select>
              <button className="btn" onClick={() => actions.reassign(caseObj.id, reassignTo)}>Reassign</button>
            </div>
            <button className="btn ghost small" onClick={() => { actions.setOptOut(caseObj.id, !caseObj.borrowerOptOut); notify(caseObj.borrowerOptOut ? "Borrower opted back in." : "Borrower opt-out recorded (demo).", "info"); }}>
              {caseObj.borrowerOptOut ? "Record opt-in" : "Record borrower opt-out (demo)"}
            </button>
          </section>
        )}

        {(caseObj.promises || []).length > 0 && (
          <section className="drawer-sec">
            <h4>Promises to pay</h4>
            <ul className="plain-list">
              {caseObj.promises.map((p) => (
                <li key={p.id}>{fmtDate(p.date)} · {formatINR(p.amount)} · <span className={`chip pstatus-${p.status.toLowerCase()}`}>{p.status}</span>{p.pendingSync ? " · pending sync" : ""}</li>
              ))}
            </ul>
          </section>
        )}

        {casePayments.length > 0 && (
          <section className="drawer-sec">
            <h4>Payments</h4>
            <ul className="plain-list">
              {casePayments.map((p) => <li key={p.gatewayPaymentId}>{formatINR(p.amount)} · <code>{p.receiptId}</code> · {fmtDateTime(p.ts)}{p.status === "PAID_CONFIRMED" ? " · webhook-confirmed" : ""}</li>)}
            </ul>
          </section>
        )}

        {(caseObj.notes || []).length > 0 && (
          <section className="drawer-sec">
            <h4>Borrower notes</h4>
            {caseObj.notes.map((n) => (
              <div key={n.id} className="note-card">
                <p>“{n.text}”</p>
                <p className="muted small">{fmtDateTime(n.ts)} · {n.source === "VOICE" ? "voice" : "typed"} · {n.lang}{n.pendingSync ? " · pending sync" : ""} <SentimentChip sentiment={n.sentiment} /></p>
              </div>
            ))}
          </section>
        )}

        <section className="drawer-sec">
          <h4>Case history</h4>
          {[...(caseObj.history || [])].reverse().map((h) => (
            <div key={h.id} className="history-item">
              <span className="h-type">{h.type}</span>
              <div><p>{h.text}</p><p className="muted small">{fmtDateTime(h.ts)}{h.pendingSync ? " · pending sync" : ""}</p></div>
            </div>
          ))}
          {!(caseObj.history || []).length && <p className="muted">No activity yet.</p>}
        </section>
      </aside>
    </div>
  );
}
