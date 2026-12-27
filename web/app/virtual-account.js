"use client";

import { useActionState } from "react";
import { confirmWithdrawal, requestWithdrawal } from "./actions";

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

function formatMoney(amount, currency) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: currency || "GBP",
  }).format(amount);
}

export default function VirtualAccount({
  loanId,
  balance,
  currency,
  isLender,
  isBorrower,
  withdrawals,
}) {
  const [requestState, requestAction, requesting] = useActionState(
    requestWithdrawal,
    null
  );
  const [confirmState, confirmAction, confirming] = useActionState(
    confirmWithdrawal,
    null
  );
  const pendingWithdrawals = withdrawals.filter(
    (withdrawal) => withdrawal.status === "pending"
  );

  return (
    <section className="virtual-account-panel" aria-labelledby="virtual-account-title">
      <div className="virtual-account-heading">
        <div>
          <div className="eyebrow">Virtual account</div>
          <h2 id="virtual-account-title">
            {formatMoney(balance, currency)} available
          </h2>
        </div>
        <span className="virtual-account-mark" aria-hidden="true">
          £
        </span>
      </div>
      <p className="form-hint">
        This tracks money set aside for the lender; it does not hold or transfer
        funds.
      </p>

      <div className="virtual-actions">
        {isLender ? (
          <div className="virtual-action">
            <h3>Request a withdrawal</h3>
            {balance > 0 ? (
              <form action={requestAction} className="loan-action-form">
                <input name="loanId" type="hidden" value={loanId} />
                <label>
                  Amount ({currency})
                  <input
                    max={balance}
                    min="0.01"
                    name="amount"
                    required
                    step="0.01"
                    type="number"
                  />
                </label>
                <label>
                  Note (optional)
                  <input
                    maxLength="500"
                    name="note"
                    placeholder="CASH or BANK TRANSFER"
                    type="text"
                  />
                </label>
                <ActionMessage state={requestState} />
                <button
                  className="primary-button"
                  disabled={requesting}
                  type="submit"
                >
                  {requesting ? "Requesting..." : "Request withdrawal"}
                </button>
              </form>
            ) : (
              <p className="form-hint">No virtual balance available to withdraw.</p>
            )}
          </div>
        ) : null}

        {isBorrower ? (
          <div className="virtual-action">
            <h3>Pending withdrawal requests</h3>
            {pendingWithdrawals.length ? (
              <form action={confirmAction} className="loan-action-form">
                <input name="loanId" type="hidden" value={loanId} />
                <label>
                  Request
                  <select defaultValue="" name="withdrawalId" required>
                    <option disabled value="">
                      Select a request
                    </option>
                    {pendingWithdrawals.map((withdrawal) => (
                      <option key={withdrawal.id} value={withdrawal.id}>
                        {formatMoney(Number(withdrawal.amount), currency)}{" "}
                        requested by {withdrawal.requested_by}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="form-hint">
                  Record the withdrawal after you have paid the lender.
                </p>
                <ActionMessage state={confirmState} />
                <button
                  className="primary-button"
                  disabled={confirming}
                  type="submit"
                >
                  {confirming ? "Recording..." : "Record withdrawal"}
                </button>
              </form>
            ) : (
              <p className="form-hint">There are no pending requests.</p>
            )}
          </div>
        ) : null}
      </div>

      {withdrawals.length ? (
        <div className="withdrawal-history">
          <h3>Withdrawal history</h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {withdrawals.map((withdrawal) => (
                  <tr key={withdrawal.id}>
                    <td>
                      {new Intl.DateTimeFormat("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      }).format(new Date(withdrawal.created_at))}
                    </td>
                    <td>{formatMoney(Number(withdrawal.amount), currency)}</td>
                    <td>
                      <span
                        className={`withdrawal-status withdrawal-status-${withdrawal.status}`}
                      >
                        {withdrawal.status}
                      </span>
                    </td>
                    <td className="note-cell">{withdrawal.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <details className="account-explanation">
        <summary>How the virtual account works</summary>
        <div>
          <p>
            Borrowers can record a payment as virtual to set the money aside for
            the lender. It counts toward the loan balance but is not a bank
            transfer and this app does not access either party&apos;s bank
            account.
          </p>
          <p>
            The lender can request a withdrawal. The borrower records it after
            paying the lender, within 14 days. A confirmed withdrawal reduces
            the virtual balance but does not change the loan balance.
          </p>
          <p>
            The lender can use the note to specify a preferred payout method,
            such as CASH or BANK TRANSFER.
          </p>
        </div>
      </details>
    </section>
  );
}
