import { useEffect, useRef, useState } from "react";
import { useRecoverIQ } from "./store.js";
import AgentView from "./components/AgentView.jsx";
import ManagerView from "./components/ManagerView.jsx";
import ExecView from "./components/ExecView.jsx";
import CaseDrawer from "./components/CaseDrawer.jsx";
import PaymentModal from "./components/PaymentModal.jsx";

function useCountUp(target, ms = 1200) {
  const [v, setV] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const from = prev.current;
    const start = performance.now();
    let raf;
    const tick = (t) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setV(from + (target - from) * e);
      if (p < 1) raf = requestAnimationFrame(tick); else prev.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

const DEMO_STEPS = [
  ["01", "Upload overdue dump", "Manager intake — dedup to one case per account"],
  ["02", "Explainable score", "Every case ranked, with printed reason codes"],
  ["03", "Route + allocate", "Low-risk → digital self-cure · High-risk → nearest senior agent"],
  ["04", "Field, offline-first", "GPS check-in + borrower's voice note, queued offline"],
  ["05", "Webhook = paid", "Case closes only on verified gateway confirmation"],
  ["06", "Sentiment shifts", "City/state repayment mood updates for executives"],
];

export default function App() {
  const { state, toasts, toast, actions } = useRecoverIQ();
  const [role, setRole] = useState("agent");
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [paymentLinkId, setPaymentLinkId] = useState(null);
  const [heroOpen, setHeroOpen] = useState(true);

  // HUD keyboard shortcuts: A / M / E switch role views (ignored while typing)
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === "a") setRole("agent");
      else if (k === "m") setRole("manager");
      else if (k === "e") setRole("exec");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const casesAnim = useCountUp(state.cases.length);
  const cities = new Set(state.cases.map((c) => c.city)).size;
  const queued = state.outbox.filter((o) => o.status === "QUEUED").length;

  const selectedCase = state.cases.find((c) => c.id === selectedCaseId) || null;
  const paymentLink = state.links.find((l) => l.id === paymentLinkId) || null;
  const paymentCase = paymentLink ? state.cases.find((c) => c.id === paymentLink.caseId) || null : null;

  const enterWorkspace = () => {
    setHeroOpen(false);
    setTimeout(() => document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  return (
    <div className="app">
      <div className="aurora" aria-hidden="true"><span className="orb o1" /><span className="orb o2" /><span className="orb o3" /></div>
      <div className="grid-overlay" aria-hidden="true" />
      <div className="noise" aria-hidden="true" />

      <header className="app-header">
        <div className="brand">
          <span className="logo-lockup" aria-label="RecoverIQ">
            <span className="lk-main">RECOVER</span><span className="lk-iq">IQ</span>
          </span>
          <span className="brand-tag">AI DEBT COLLECTIONS · BANKS &amp; NBFCs</span>
        </div>

        <nav className="role-tabs" aria-label="Role views">
          {[["agent", "[A] Agent"], ["manager", "[M] Manager"], ["exec", "[E] Executive"]].map(([v, label]) => (
            <button key={v} className={`tab ${role === v ? "active" : ""}`} onClick={() => setRole(v)}>{label}</button>
          ))}
        </nav>

        <div className="header-actions">
          <button
            className={`conn-pill ${state.online ? "on" : "off"}`}
            onClick={() => actions.setOnline(!state.online)}
            title={state.online ? "Simulate losing connectivity — actions will queue offline" : "Reconnect — queued actions sync now"}
          >
            <span className="conn-dot" />
            {state.online ? "Online" : "Offline"}
            {queued > 0 && <span className="queued-badge">{queued} queued</span>}
          </button>
          <button className="btn ghost small" onClick={() => { if (window.confirm("Reset demo data to the seeded synthetic portfolio?")) actions.resetDemo(); }}>Reset demo</button>
        </div>
      </header>

      {heroOpen ? (
        <section className="hero">
          <p className="eyebrow">Hack UP 2026 · Open Innovation · Selected PS: AI-Powered Debt Collections</p>
          <p className="radar-chip">LIVE RADAR: LUCKNOW HQ · 26.85°N 80.91°E · 75 DISTRICTS · 6 HUBS</p>
          <h1>One case. One trail.<br /><span className="grad-animated">Full visibility.</span></h1>
          <p className="hero-sub">
            Overdue accounts in, ranked work queues out — explainable risk scores, pin-code allocation,
            offline-first field agents, borrower voice notes, and payments that only count when the
            gateway confirms. Built for Uttar Pradesh's NBFC &amp; microfinance reality.
          </p>
          <div className="hero-cta-row">
            <button className="btn primary big" onClick={enterWorkspace}>Open live workspace ↓</button>
            <div className="hero-stats">
              <span><b>{Math.round(casesAnim)}</b> demo cases</span>
              <span><b>{cities}</b> hub cities</span>
              <span><b>{state.agents.length}</b> field agents</span>
              <span><b>{state.payments.length}</b> webhook-confirmed payments</span>
            </div>
          </div>
          <div className="hero-steps">
            {DEMO_STEPS.map(([n, t, d]) => (
              <div className="hero-step" key={n}><span className="step-n">{n}</span><b>{t}</b><small>{d}</small></div>
            ))}
          </div>
          <div className="marquee" aria-hidden="true">
            <div className="marquee-track">
              {Array.from({ length: 8 }).map((_, i) => (
                <span key={i}>ONE CASE ✦ ONE TRAIL ✦ FULL VISIBILITY ✦ WEBHOOK-CONFIRMED ✦&nbsp;</span>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <button className="expand-bar" onClick={() => setHeroOpen(true)}>RecoverIQ — the 3-minute demo flow <span>show intro ↑</span></button>
      )}

      <main id="workspace" className="workspace">
        <div key={role} className="view-enter">
          {role === "agent" && <AgentView state={state} actions={actions} onOpenCase={setSelectedCaseId} />}
          {role === "manager" && <ManagerView state={state} actions={actions} onOpenCase={setSelectedCaseId} notify={toast} />}
          {role === "exec" && <ExecView state={state} onOpenCase={setSelectedCaseId} />}
        </div>
      </main>

      <footer className="app-footer">
        <span>RecoverIQ prototype · <b>Synthetic demo data only</b> — no real borrowers.</span>
        <span>Gateway &amp; messaging simulated behind production interfaces · Core logic in <code>prototype/src/core.js</code> (13 unit tests) ports server-side for the pilot.</span>
      </footer>

      {selectedCase && (
        <CaseDrawer
          caseObj={selectedCase}
          agents={state.agents}
          mode={role === "agent" ? "agent" : "manager"}
          payments={state.payments}
          online={state.online}
          actions={actions}
          notify={toast}
          onOpenPayment={setPaymentLinkId}
          onClose={() => setSelectedCaseId(null)}
        />
      )}

      {paymentLink && paymentCase && (
        <PaymentModal
          link={paymentLink}
          caseObj={paymentCase}
          onClose={() => setPaymentLinkId(null)}
          onPay={(id) => actions.payLink(id)}
          onReplay={(id) => actions.replayWebhook(id)}
          onFail={(id) => actions.failPayment(id)}
        />
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.type}`}>{t.msg}</div>)}
      </div>
    </div>
  );
}
