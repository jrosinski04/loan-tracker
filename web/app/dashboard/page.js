import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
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
    .select("*");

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
  const progress =
    totalAmount > 0
      ? Math.min(Math.max((totalPaid / totalAmount) * 100, 0), 100)
      : 0;
  const currency = selectedLoan?.currency || "GBP";
  const payoffEstimate = estimatePayoff(payments, balance);

  return (
    <main className="dashboard-shell">
      <header className="dashboard-header">
        <a className="brand" href="/dashboard" aria-label="Loan Tracker dashboard">
          <span className="brand-mark" aria-hidden="true">
            £
          </span>
          <span>Loan Tracker</span>
        </a>
        <div className="user-actions">
          <span className="welcome-user">Hi, {username}</span>
          <form action={signOut}>
            <button className="secondary-button" type="submit">
              Log out
            </button>
          </form>
        </div>
      </header>

      <section className="dashboard-content">
        <div className="dashboard-heading">
          <div>
            <div className="eyebrow">Your account</div>
            <h1>Loan dashboard</h1>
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
            <section className="summary-grid" aria-label="Loan summary">
              <article className="summary-card balance-card">
                <div className="card-label">Remaining balance</div>
                <div className="balance-amount">
                  {formatMoney(balance, currency)}
                </div>
                <div className="progress-track">
                  <div
                    className="progress-value"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="progress-caption">
                  {formatMoney(Math.max(totalPaid, 0), currency)} paid of{" "}
                  {formatMoney(totalAmount, currency)}
                </div>
              </article>
              <article className="summary-card">
                <div className="card-label">Loan</div>
                <h2 className="loan-title">{selectedLoan.note || "Loan"}</h2>
                <div className="card-detail">
                  {selectedLoan.lender_email === user.email
                    ? `Borrower: ${selectedLoan.borrower_email}`
                    : `Lender: ${selectedLoan.lender_email}`}
                </div>
              </article>
              <article className="summary-card">
                <div className="card-label">Estimated payoff</div>
                <h2 className="estimate-value">
                  {payoffEstimate || "Not enough payment history"}
                </h2>
                <div className="card-detail">
                  Based on your recent payment pattern
                </div>
              </article>
            </section>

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
      </section>
    </main>
  );
}
