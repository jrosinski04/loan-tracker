# Loan Tracker web app

This is the Next.js app for the web migration. The existing Streamlit app remains
at the repository root while features are rebuilt and verified here.

The current web app supports Supabase password login, session refresh, and a
read-only loan dashboard with payment history.

## Run locally

Use Node.js 22 or newer:

```sh
Copy-Item .env.example .env.local
# Fill in your Supabase URL and publishable (or legacy anon) key in .env.local.
npm install
npm run dev
```

Then open `http://localhost:3000`.

## Deploy to Vercel

Create a Vercel project from this repository and set **Root Directory** to
`web`. Vercel will detect Next.js and use the package scripts automatically.
Configure `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the Vercel project environment.

The app uses a Supabase publishable/anon key and the signed-in user's session
when reading loan and payment data. Confirm that Supabase Row Level Security
policies restrict `loans` and `payments` to the appropriate loan participants
before deploying. Never use a Supabase service-role key or Resend API key in a
`NEXT_PUBLIC_` variable.

Payment recording, virtual-account withdrawals, email notifications, password
settings, and scheduled reminders still need to be migrated.
