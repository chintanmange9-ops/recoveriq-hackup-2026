import { formatINR } from "../core.js";

export { formatINR };

export function BandChip({ band }) {
  return <span className={`chip band-${String(band || "LOW").toLowerCase()}`}>{band || "—"}</span>;
}

export function StatusChip({ status }) {
  const label = {
    NEW: "New", ASSIGNED: "Assigned", DIGITAL_TRACK: "Digital track", PTP: "Promise to pay",
    PAID_CONFIRMED: "Paid (confirmed)", DISPUTED: "Dispute", ESCALATED: "Escalated",
  }[status] || status;
  return <span className={`chip status-${String(status || "").toLowerCase()}`}>{label}</span>;
}

export function SentimentChip({ sentiment }) {
  if (!sentiment) return <span className="chip neutral">No signal</span>;
  return <span className={`chip sent-${sentiment.toLowerCase()}`}>{sentiment}</span>;
}

export function ScoreReasons({ reasons, score }) {
  if (!reasons?.length) return <p className="muted small">No score drivers yet.</p>;
  return (
    <ul className="reasons">
      {reasons.map((r, i) => (
        <li key={i}>
          <span>{r.label} <code>{r.code}</code></span>
          <b className={r.points < 0 ? "neg" : ""}>{r.points > 0 ? `+${r.points}` : r.points}</b>
        </li>
      ))}
      <li className="total"><span>Total score</span><b>{score}</b></li>
    </ul>
  );
}

export function maskPhone(phone) {
  const p = String(phone || "");
  if (p.length < 4) return "••••";
  return `••••••${p.slice(-4)}`;
}

export function fmtDateTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
export function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(String(iso).length === 10 ? iso + "T00:00:00" : iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function EmptyState({ title, body }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  );
}
