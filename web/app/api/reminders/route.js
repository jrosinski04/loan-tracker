import { createClient } from "@supabase/supabase-js";
import { escapeHtml, getAppUrl, sendNotification } from "@/lib/notifications";

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not configured.`);
  }
  return value;
}

export async function GET(request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return Response.json(
      { error: "CRON_SECRET is not configured." },
      { status: 500 }
    );
  }
  if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const supabase = createClient(
      requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
      requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const todayDay = today.getUTCDate();
    const tomorrowDay = tomorrow.getUTCDate();
    const dueDays = [...new Set([todayDay, tomorrowDay])];
    const { data: loans, error } = await supabase
      .from("loans")
      .select("borrower_email,payment_day")
      .in("payment_day", dueDays);

    if (error) {
      throw error;
    }

    let sent = 0;
    let failed = 0;
    const dashboardUrl = escapeHtml(`${getAppUrl()}/dashboard`);

    for (const loan of loans || []) {
      const dueText = loan.payment_day === todayDay ? "today" : "tomorrow";
      const displayName = escapeHtml(
        loan.borrower_email.split("@")[0] || "there"
      );

      try {
        await sendNotification({
          to: loan.borrower_email,
          subject: "Upcoming loan payment reminder",
          html: `<h2>Hi ${displayName},</h2><p>This is a friendly reminder that your next loan payment is due <strong>${dueText}</strong>.</p><p>View your balance and record your payment at <a href="${dashboardUrl}">${dashboardUrl}</a>.</p>${dueText === "today" ? "<p>If you have already made this payment, please disregard this message.</p>" : ""}`,
        });
        sent += 1;
      } catch (sendError) {
        failed += 1;
        console.error("Scheduled payment reminder failed:", sendError);
      }
    }

    return Response.json(
      { sent, failed },
      { status: failed ? 500 : 200 }
    );
  } catch (error) {
    console.error("Scheduled payment reminders failed:", error);
    return Response.json(
      { error: "Unable to send scheduled payment reminders." },
      { status: 500 }
    );
  }
}
