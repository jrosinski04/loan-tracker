import { redirect } from "next/navigation";
import Image from "next/image";
import PaymentForm from "@/app/payment-form";
import SettingsPanel from "@/app/settings-panel";
import VirtualAccount from "@/app/virtual-account";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function formatMoney(amount, currency) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: currency || "GBP",
  }).format(amount);
}

function estimatePayoff(payments, balance) {
  if (balance <= 0) {
    return "Paid off";
  }

  const recentPayments = payments
    .filter((payment) => Number(payment.amount) > 0)
    .sort(
      (first, second) =>
        new Date(first.created_at) - new Date(second.created_at)
    )
    .slice(-5);

  if (recentPayments.length < 2) {
    return null;
  }

  const dates = recentPayments.map((payment) => new Date(payment.created_at));
  const intervals = dates
    .slice(1)
    .map((date, index) => Math.floor((date - dates[index]) / 86400000))
    .filter((interval) => interval > 0);

  if (!intervals.length) {
    return null;
  }

  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  };
  const interval = median(intervals);

  if (interval < 15) {
    return null;
  }

  const averageAmount = median(
    recentPayments.map((payment) => Number(payment.amount))
  );
  const estimated = new Date(dates[dates.length - 1]);
  estimated.setDate(
    estimated.getDate() +
      Math.round(Math.ceil(balance / averageAmount) * interval)
  );

  return `Around ${new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
  }).format(estimated)}`;
}

function getNextPaymentDate(paymentDay, payments) {
  const day = Number(paymentDay);
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    return null;
  }

  const now = new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );

  const latestPayment = payments.reduce((latest, payment) => {
    const paymentDate = new Date(payment.created_at);
    return !latest || paymentDate > latest ? paymentDate : latest;
  }, null);

  const latestPaymentDate =
    latestPayment &&
    new Date(
      Date.UTC(
        latestPayment.getUTCFullYear(),
        latestPayment.getUTCMonth(),
        latestPayment.getUTCDate()
      )
    );

  let year = today.getUTCFullYear();
  let month = today.getUTCMonth();
  let candidate = new Date(
    Date.UTC(year, month, Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()))
  );

  if (candidate < today) {
    month += 1;
  } else if (candidate.getTime() === today.getTime() &&
             latestPaymentDate?.getTime() === today.getTime()) {
    month += 1;
  }

  if (month > 11) {
    year += Math.floor(month / 12);
    month %= 12;
  }

  candidate = new Date(
    Date.UTC(year, month, Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()))
  );

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(candidate);
}

function PaymentGauge({ title, value, maximum, currency, color }) {
  const radius = 82;
  const pathLength = Math.PI * radius;
  const progress =
    maximum > 0 ? Math.min(Math.max(value / maximum, 0), 1) : 0;
  const valueLength = pathLength * progress;
  const needleAngle = 180 + progress * 180;
  const arc = "M 18 104 A 82 82 0 0 1 182 104";

  return (
    <article className="summary-card gauge-card">
      <div className="card-label">{title}</div>
      <svg
        aria-label={`${title}: ${formatMoney(value, currency)}`}
        className="gauge-visual"
        role="img"
        style={{
          "--gauge-length": `${valueLength}`,
          "--gauge-target-length": `${valueLength}`,
          "--needle-angle": `${needleAngle}deg`,
          "--gauge-target-angle": `${needleAngle}deg`,
        }}
        viewBox="0 0 200 112"
      >
        <path
          d={arc}
          fill="none"
          stroke="rgba(255, 255, 255, 0.12)"
          strokeWidth="14"
        />
        <path
          d={arc}
          className="gauge-progress-arc"
          fill="none"
          stroke={color}
          strokeLinecap="round"
          strokeWidth="14"
        />
        <g className="gauge-needle">
          <line
            x1="100"
            y1="104"
            x2="165"
            y2="104"
            stroke="#101626"
            strokeLinecap="round"
            strokeWidth="8"
          />
          <line
            x1="100"
            y1="104"
            x2="165"
            y2="104"
            stroke="#f4f5fb"
            strokeLinecap="round"
            strokeWidth="3"
          />
        </g>
        <circle
          cx="100"
          cy="104"
          r="8"
          fill="#151a2b"
          stroke="#f4f5fb"
          strokeWidth="2"
        />
        <circle cx="100" cy="104" r="3" fill={color} />
      </svg>
      <div className="gauge-value">{formatMoney(value, currency)}</div>
    </article>
  );
}

function LoanPicker({ loans, selectedLoan }) {
  if (loans.length < 2) {
    return null;
  }

  return (
    <form action="/dashboard" className="loan-picker">
      <label htmlFor="loan">Loan</label>
      <select defaultValue={selectedLoan.id} id="loan" name="loan">
        {loans.map((loan) => (
          <option key={loan.id} value={loan.id}>
            {loan.note || "Loan"} — {formatMoney(loan.total_amount, loan.currency)}
            {` (Lender: ${loan.lender?.display_name || loan.lender_email})`}
          </option>
        ))}
      </select>
      <button className="secondary-button" type="submit">
        View
      </button>
    </form>
  );
}

export default async function Dashboard({ searchParams }) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError && authError.name !== "AuthSessionMissingError") {
    throw authError;
  }
  if (!user) {
    redirect("/");
  }

  const { data: loans, error: loansError } = await supabase
    .from("loans")
    .select(`
      *,
      lender:profiles!lender_id(display_name),
      borrower:profiles!borrower_id(display_name)
    `);

  if (loansError) {
    throw loansError;
  }

  const availableLoans = loans || [];
  const params = await searchParams;
  const selectedLoan =
    availableLoans.find((loan) => loan.id === params?.loan) ||
    availableLoans[0];
  const username =
    user.user_metadata?.display_name || user.email?.split("@")[0] || "there";

  let payments = [];
  let withdrawals = [];
  if (selectedLoan) {
    const { data, error } = await supabase
      .from("payments")
      .select("*")
      .eq("loan_id", selectedLoan.id)
      .order("created_at", { ascending: false });

    if (error) {
      throw error;
    }
    payments = data || [];

    if (selectedLoan.virtual_account) {
      const {
        data: withdrawalData,
        error: withdrawalsError,
      } = await supabase
        .from("withdrawals")
        .select("*")
        .eq("loan_id", selectedLoan.id)
        .order("created_at", { ascending: false });

      if (withdrawalsError) {
        throw withdrawalsError;
      }
      withdrawals = withdrawalData || [];
    }
  }

  const totalAmount = Number(selectedLoan?.total_amount || 0);
  const totalPaid = payments.reduce(
    (sum, payment) => sum + Number(payment.amount || 0),
    0
  );
  const remainingByPayment = new Map();
  let cumulativePaid = 0;
  [...payments]
    .sort(
      (first, second) =>
        new Date(first.created_at) - new Date(second.created_at)
    )
    .forEach((payment) => {
      cumulativePaid += Number(payment.amount || 0);
      remainingByPayment.set(
        payment.id,
        totalAmount - cumulativePaid
      );
    });
  const balance = Math.max(totalAmount - totalPaid, 0);
  const virtualBalance = Math.max(
    payments.reduce(
      (total, payment) =>
        total +
        (payment.type === "Virtual"
          ? Math.max(Number(payment.amount || 0), 0)
          : 0),
      0
    ) -
      withdrawals.reduce(
        (total, withdrawal) =>
          total +
          (withdrawal.status === "confirmed"
            ? Math.max(Number(withdrawal.amount || 0), 0)
            : 0),
        0
      ),
    0
  );
  const currency = selectedLoan?.currency || "GBP";
  const payoffEstimate = estimatePayoff(payments, balance);
  const nextPaymentDate = getNextPaymentDate(
    selectedLoan?.payment_day,
    payments
  );
  const isSeatIbiza = selectedLoan?.note === "SEAT IBIZA";
  const isBorrower =
    selectedLoan?.borrower_email?.toLowerCase() === user.email?.toLowerCase();
  const isLender =
    selectedLoan?.lender_email?.toLowerCase() === user.email?.toLowerCase();
  const otherPartyLabel = isLender ? "Borrower" : "Lender";
  const otherPartyName = isLender
    ? selectedLoan?.borrower?.display_name || selectedLoan?.borrower_email
    : selectedLoan?.lender?.display_name || selectedLoan?.lender_email;
  const canRecord =
    (isBorrower && selectedLoan?.borrower_can_record_payment) ||
    (isLender && selectedLoan?.lender_can_record_payment);

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <a className="brand" href="/dashboard" aria-label="Loan Tracker dashboard">
          <img src="/zbuklogo.png" alt="ZBUK Logo" className="logo" />
          <span>ZBUK Loan Tracker</span>
        </a>
        <div className="user-actions">
          <SettingsPanel username={username} />
        </div>
      </header>

      <section className="dashboard-content">
        <div className="dashboard-heading">
          <div className="dashboard-title-group">
            <div>
              <div className="eyebrow">Your account</div>
              <h1>{isSeatIbiza ? "Car Finance Dashboard" : "Loan dashboard"}</h1>
            </div>
            {isSeatIbiza ? (
              <Image
                alt="SEAT Ibiza"
                className="vehicle-image"
                height={430}
                preload
                src="/seatibiza.webp"
                width={800}
              />
            ) : null}
          </div>
          {selectedLoan ? (
            <LoanPicker loans={availableLoans} selectedLoan={selectedLoan} />
          ) : null}
        </div>

        {!selectedLoan ? (
          <div className="empty-state">
            <h2>No loans found</h2>
            <p>
              There are no loans available for this account. If you expected to
              see one, contact the person managing your loan.
            </p>
          </div>
        ) : (
          <>
            <section className="gauge-grid" aria-label="Loan summary">
              <PaymentGauge
                color="#70d49d"
                currency={currency}
                maximum={totalAmount}
                title="Total paid"
                value={Math.max(totalPaid, 0)}
              />
              <PaymentGauge
                color="#ff786f"
                currency={currency}
                maximum={Math.max(totalAmount, balance, 0)}
                title="Remaining balance"
                value={balance}
              />
              <article className="summary-card gauge-info-card">
                <div className="card-label">Total loan amount</div>
                <div className="balance-amount">
                  {formatMoney(totalAmount, currency)}
                </div>
                <div className="card-label payoff-label">Estimated payoff</div>
                <h2 className="estimate-value">
                  {payoffEstimate || "Not enough payment history"}
                </h2>
                <div className="card-label next-payment-label">Next payment</div>
                <h2 className="estimate-value">
                  {nextPaymentDate || "Not scheduled"}
                </h2>
                <div className="card-detail">
                  {selectedLoan.note || "Loan"} · {otherPartyLabel}: {otherPartyName}
                </div>
              </article>
            </section>

            {canRecord || selectedLoan.virtual_account ? (
              <div className="loan-actions-grid">
                {canRecord ? (
                  <PaymentForm
                    balance={balance}
                    currency={currency}
                    isBorrower={isBorrower}
                    isLender={isLender}
                    loanId={selectedLoan.id}
                    virtualAccount={Boolean(selectedLoan.virtual_account)}
                  />
                ) : null}

                {selectedLoan.virtual_account ? (
                  <VirtualAccount
                    balance={virtualBalance}
                    currency={currency}
                    isBorrower={isBorrower}
                    isLender={isLender}
                    loanId={selectedLoan.id}
                    withdrawals={withdrawals}
                  />
                ) : null}
              </div>
            ) : null}

            <section className="history-section">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">Your activity</div>
                  <h2>Payment history</h2>
                </div>
                <span className="history-count">
                  {payments.length} {payments.length === 1 ? "payment" : "payments"}
                </span>
              </div>
              {payments.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Amount</th>
                        <th>Payment method</th>
                        <th>Remaining</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((payment) => (
                        <tr key={payment.id}>
                          <td>
                            {new Intl.DateTimeFormat("en-GB", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            }).format(new Date(payment.created_at))}
                          </td>
                          <td
                            className={
                              Number(payment.amount) < 0
                                ? "amount-negative"
                                : "amount-positive"
                            }
                          >
                            {formatMoney(Number(payment.amount), currency)}
                          </td>
                          <td>{payment.type}</td>
                          <td>
                            {formatMoney(
                              remainingByPayment.get(payment.id),
                              currency
                            )}
                          </td>
                          <td className="note-cell">{payment.note || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="empty-history">No payments recorded yet.</p>
              )}
            </section>
          </>
        )}

        <details className="privacy-policy">
          <summary>Privacy policy</summary>
          <div className="privacy-policy-content">
            <p>
              <strong>Last updated: April 2026</strong>
            </p>
            <h3>Data we collect</h3>
            <p>
              Loan Tracker stores your name, email address, and loan activity.
              Passwords are managed by Supabase Authentication; this app does
              not store your plain-text password. We do not access your bank
              accounts or credit scores.
            </p>
            <h3>How we use your information</h3>
            <p>
              Your information identifies your account, links you to loan
              records, and supports payment and withdrawal notifications sent
              through Resend.
            </p>
            <h3>Security and retention</h3>
            <p>
              Data is hosted in Supabase. Personal information and associated
              loan data are retained for up to six months after a loan is
              marked complete, then deleted.
            </p>
            <h3>Storage and your rights</h3>
            <p>
              We do not sell personal information. You can request access to or
              deletion of your data by contacting{" "}
              <a href="mailto:info@zbuk.org">info@zbuk.org</a>.
            </p>
            <h3>Cookies</h3>
            <p>
              Essential cookies maintain your authenticated session.
            </p>
          </div>
        </details>
      </section>
    </main>
  );
}
