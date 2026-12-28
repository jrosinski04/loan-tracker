# Loan Tracker web app

This is the Next.js app for the web migration. The existing Streamlit app remains
at the repository root while features are rebuilt and verified here.

The web app supports Supabase password login, loan/payment history, payment
recording, virtual-account withdrawals, password updates, and email
notifications.

## Run locally

Use Node.js 22 or newer:

```sh
Copy-Item .env.example .env.local
# Fill in Supabase, Resend, app URL, and cron values in .env.local as needed.
npm install
npm run dev
```

Then open `http://localhost:3000`.

## Deploy to Vercel

Create a Vercel project from this repository and set **Root Directory** to
`web`. Vercel will detect Next.js and use the package scripts automatically.
Configure `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the Vercel project environment.
Set `RESEND_API_KEY` and `APP_URL` to enable email notifications. The daily
reminder endpoint also requires `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET`;
the service-role key is used only on the server. The existing GitHub Actions
workflow triggers reminders at 08:00 UTC. After deploying, set `WEB_APP_URL`
to the Vercel origin and set the same `CRON_SECRET` in GitHub Actions and
Vercel; the workflow will call the web endpoint instead of the legacy Python
reminder script. Do not enable a second Vercel Cron schedule for this endpoint.

The app uses a Supabase publishable/anon key and the signed-in user's session
when reading and changing loan data. Confirm that Supabase Row Level Security
policies restrict `loans`, `payments`, and `withdrawals` to the appropriate
loan participants before deploying. Policies should also enforce who may
insert payments, based on the loan's recording permissions, and who may request
or confirm withdrawals. The server actions repeat these checks, but RLS is
still the database security boundary. Never use a Supabase service-role key or
Resend API key in a `NEXT_PUBLIC_` variable.

If Supabase rejects a refresh token as invalid, the proxy clears the stale
session cookies so the user can sign in again instead of receiving a server
error.
