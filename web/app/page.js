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
          <img src="/zbuklogo.png" alt="ZBUK Logo" className="logo" />
          <span>ZBUK Loan Tracker</span>
        </a>
      </header>

      <section className="welcome-card login-card" aria-labelledby="welcome-title">
        <div className="eyebrow">Welcome back</div>
        <br></br>
        <p className="intro">
          Sign in to view your loan balance, payment history, and account
          updates.
        </p>
        <LoginForm />
      </section>

      <footer className="footer">
        <span>2.0.0</span>
        <span>ZBUK Loan Tracker</span>
      </footer>
    </main>
  );
}
