"use client";

import { useActionState, useState } from "react";
import { recordPayment } from "./actions";

function ActionMessage({ state }) {
  if (state?.error) {
    return (
      <p className="form-message form-message-error" role="alert">
        {state.error}
      </p>
    );
  }
  if (state?.message) {
    return (
      <p
        className={`form-message ${
          state.warning ? "form-message-warning" : "form-message-success"
        }`}
        role="status"
      >
        {state.message}
      </p>
    );
  }
  return null;
}

export default function PaymentForm({
  loanId,
  balance,
  currency,
  isLender,
  isBorrower,
  virtualAccount,
}) {
  const [state, formAction, pending] = useActionState(recordPayment, null);
  const [paymentAction, setPaymentAction] = useState("record");
  const [paymentType, setPaymentType] = useState("Bank Transfer");
  const canUseVirtual =
    virtualAccount && (isBorrower || (isLender && paymentAction === "record"));
  const cannotPayMinimum = isBorrower && balance < 20;

  return (
    <section className="action-card" aria-labelledby="record-payment-heading">
      <div className="action-card-heading">
        <div className="eyebrow">Keep your loan up to date</div>
        <h2 id="record-payment-heading">Record a payment</h2>
      </div>
      <form action={formAction} className="loan-action-form">
        <input name="loanId" type="hidden" value={loanId} />
        {isLender ? (
          <label>
            Payment action
            <select
              name="paymentAction"
              onChange={(event) => {
                setPaymentAction(event.target.value);
                if (event.target.value === "lend") {
                  setPaymentType("Bank Transfer");
                }
              }}
              value={paymentAction}
            >
              <option value="record">Record payment from borrower</option>
              <option value="lend">Lend additional amount</option>
            </select>
          </label>
        ) : null}
        <label>
          Amount ({currency})
          <input
            max={isBorrower ? balance : undefined}
            min="20"
            name="amount"
            required
            step="0.01"
            type="number"
          />
        </label>
        <label>
          Payment method
          <select
            name="paymentType"
            onChange={(event) => setPaymentType(event.target.value)}
            value={paymentType}
          >
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="Cash">Cash</option>
            {canUseVirtual ? <option value="Virtual">Virtual account</option> : null}
          </select>
        </label>
        <label>
          Note (optional)
          <input maxLength="500" name="note" type="text" />
        </label>
        {isLender ? (
          <label className="checkbox-label">
            <input defaultChecked name="sendNotification" type="checkbox" />
            Send an email notification
          </label>
        ) : null}
        {cannotPayMinimum ? (
          <p className="form-hint">
            The remaining balance is below the minimum payment of £20.00.
          </p>
        ) : null}
        <ActionMessage state={state} />
        <button
          className="primary-button"
          disabled={pending || cannotPayMinimum}
          type="submit"
        >
          {pending ? "Saving payment..." : "Submit payment"}
        </button>
      </form>
    </section>
  );
}
