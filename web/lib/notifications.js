import "server-only";
import { Resend } from "resend";

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export function getAppUrl() {
  const value = process.env.APP_URL;
  if (!value) {
    throw new Error("APP_URL is not configured.");
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("APP_URL must be a valid absolute URL.");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("APP_URL must use HTTP or HTTPS.");
  }

  return url.toString().replace(/\/$/, "");
}

export async function sendNotification({ to, subject, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not configured.");
  }

  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send({
    from: "info@zbuk.org",
    to,
    subject,
    html,
  });

  if (error) {
    throw new Error(`Resend notification failed: ${error.message}`);
  }
}
