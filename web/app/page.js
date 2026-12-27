import { redirect } from "next/navigation";
import LoginForm from "./login-form";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();

  if (error && error.name !== "AuthSessionMissingError") {
    throw error;
  }

  if (data.user) {
    redirect("/dashboard");
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Loan Tracker home">
          <span className="brand-mark" aria-hidden="true">
            £
          </span>
          <span>Loan Tracker</span>
        </a>
        <span className="status-pill">
          <span className="status-dot" aria-hidden="true" />
          Private loan dashboard
        </span>
      </header>

      <section className="welcome-card login-card" aria-labelledby="welcome-title">
        <div className="eyebrow">Welcome back</div>
        <h1 id="welcome-title">Your loans, all in one place.</h1>
        <p className="intro">
          Sign in to view your loan balance, payment history, and account
          updates.
        </p>
        <LoginForm />
      </section>

      <footer className="footer">
        <span>Private loan tracking, without the guesswork.</span>
        <span>Loan Tracker</span>
      </footer>
    </main>
  );
}
