import { useState } from "react";
import { formatINR, maskPhone } from "./common.jsx";

/**
 * Borrower-facing payment page (what the payment link opens).
 * Simulated Razorpay test checkout: "Pay" fires a signed webhook via onPay();
 * the case flips to PAID only inside the store after verification.
 */
export default function PaymentModal({ link, caseObj, onClose, onPay, onReplay, onFail }) {
  const [step, setStep] = useState("details"); // details | processing | success | failed
  const [record, setRecord] = useState(null);

  if (!link || !caseObj) return null;

  const pay = () => {
    setStep("processing");
    setTimeout(() => {
      const res = onPay(link.id);
      if (res?.ok) { setRecord(res.record); setStep("success"); }
      else setStep("failed");
    }, 1000);
  };

  const decline = () => {
    onFail(link.id);
    setStep("failed");
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal payment-modal">
        <button className="modal-close" onClick={onClose} aria-label="Close">×</button>
        <p className="eyebrow">Demo NBFC Ltd · Secure payment</p>
        <h3>Borrower payment page</h3>
        <p className="muted small">Opened from the nudge payment link for <b>{caseObj.borrowerName}</b> ({maskPhone(caseObj.phone)}) · {caseObj.city}</p>

        <div className="pay-summary">
          <div><span>Amount due</span><b>{formatINR(link.amount)}</b></div>
          <div><span>Case</span><b>{caseObj.loanAccountId}</b></div>
          <div><span>Product</span><b>{caseObj.product}</b></div>
          <div><span>Gateway</span><b>Razorpay (test mode — simulated)</b></div>
        </div>

        {step === "details" && (
          <>
            <button className="btn primary big" onClick={pay}>Pay {formatINR(link.amount)} with UPI</button>
            <button className="btn ghost small" onClick={decline}>Simulate failed payment instead</button>
            <p className="muted small">Your case updates only after the payment gateway confirms via signed webhook — try the failed path to see the case stay unpaid, then pay properly.</p>
          </>
        )}

        {step === "processing" && (
          <div className="processing"><div className="spinner" /><p>Contacting gateway… webhook will confirm the payment.</p></div>
        )}

        {step === "success" && record && (
          <div className="receipt">
            <div className="receipt-check">✓</div>
            <h4>Payment confirmed</h4>
            <p><b>{formatINR(record.amount)}</b> received · Receipt <code>{record.receiptId}</code></p>
            <p className="muted small">Gateway ref {record.gatewayPaymentId} · verified by signed webhook · case now PAID_CONFIRMED</p>
            <div className="row">
              <button className="btn small" onClick={() => onReplay(link.id)}>Replay webhook (demo)</button>
              <button className="btn primary small" onClick={onClose}>Done</button>
            </div>
            <p className="muted small">Replay sends the same webhook again — the store must ignore it (no double posting).</p>
          </div>
        )}

        {step === "failed" && (
          <div className="receipt failed">
            <div className="receipt-check fail">!</div>
            <h4>Payment not completed</h4>
            <p className="muted">The case remains unpaid — status changes only on gateway confirmation.</p>
            <div className="row">
              <button className="btn small" onClick={() => setStep("details")}>Try again</button>
              <button className="btn primary small" onClick={onClose}>Close</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
