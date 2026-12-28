"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  escapeHtml,
  getAppUrl,
  sendNotification,
} from "@/lib/notifications";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const paymentTypes = ["Bank Transfer", "Cash"];

function readText(formData, name) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function parseAmount(value) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) {
    return null;
  }

  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function formatMoney(amount, currency) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: currency || "GBP",
  }).format(amount);
}

async function getLoanContext(formData) {
  const loanId = readText(formData, "loanId");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      loanId
    )
  ) {
    return { error: "Select a valid loan." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError && authError.name !== "AuthSessionMissingError") {
    throw authError;
  }
  if (!user?.email) {
    redirect("/");
  }

  const { data: loan, error: loanError } = await supabase
    .from("loans")
    .select("*")
    .eq("id", loanId)
    .maybeSingle();

  if (loanError) {
    throw loanError;
  }
  if (!loan) {
    return { error: "Loan not found or access denied." };
  }

  const email = user.email.toLowerCase();
  const isBorrower = email === loan.borrower_email.toLowerCase();
  const isLender = email === loan.lender_email.toLowerCase();
  if (!isBorrower && !isLender) {
    return { error: "You do not have access to this loan." };
  }

  return { supabase, user, loan, isBorrower, isLender };
}

async function getLoanPayments(supabase, loanId, columns) {
  const { data, error } = await supabase
    .from("payments")
    .select(columns)
    .eq("loan_id", loanId);

  if (error) {
    throw error;
  }
  return data || [];
}

async function getVirtualBalance(supabase, loanId) {
  const [payments, withdrawalsResult] = await Promise.all([
    getLoanPayments(supabase, loanId, "amount,type"),
    supabase
      .from("withdrawals")
      .select("amount,status")
      .eq("loan_id", loanId),
  ]);

  if (withdrawalsResult.error) {
    throw withdrawalsResult.error;
  }

  const virtualPayments = payments.reduce(
    (total, payment) =>
      total +
      (payment.type === "Virtual" ? Math.max(Number(payment.amount), 0) : 0),
    0
  );
  const confirmedWithdrawals = (withdrawalsResult.data || []).reduce(
    (total, withdrawal) =>
      total +
      (withdrawal.status === "confirmed"
        ? Math.max(Number(withdrawal.amount), 0)
        : 0),
    0
  );

  return Math.max(virtualPayments - confirmedWithdrawals, 0);
}

async function notifyAfterSave(details, label) {
  try {
    await sendNotification(
      typeof details === "function" ? details() : details
    );
    return null;
  } catch (error) {
    console.error(`${label}; the database change was saved but email failed:`, error);
    return "Saved successfully, but the email notification could not be sent.";
  }
}

function loanEmailSummary(balance, currency) {
  const dashboardUrl = escapeHtml(`${getAppUrl()}/dashboard`);
  return `<p><strong>Remaining balance:</strong> ${escapeHtml(
    formatMoney(balance, currency)
  )}</p><p>See full loan details at <a href="${dashboardUrl}">${dashboardUrl}</a></p>`;
}

export async function signIn(_previousState, formData) {
  const email = formData.get("email");
  const password = formData.get("password");

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password
  ) {
    return { error: "Enter your email address and password." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    if (
      error.code === "invalid_credentials" ||
      error.message.toLowerCase().includes("invalid login credentials")
    ) {
      return { error: "Incorrect email or password. Please try again." };
    }

    console.error("Supabase sign-in failed:", error);
    return { error: "Unable to sign in right now. Please try again." };
  }

  redirect("/dashboard");
}

export async function recordPayment(_previousState, formData) {
  const context = await getLoanContext(formData);
  if (context.error) {
    return { error: context.error };
  }

  const { supabase, user, loan, isBorrower, isLender } = context;
  const canRecord =
    (isBorrower && loan.borrower_can_record_payment) ||
    (isLender && loan.lender_can_record_payment);
  if (!canRecord) {
    return { error: "You are not allowed to record payments for this loan." };
  }

  const amount = parseAmount(readText(formData, "amount"));
  if (amount === null || Math.round(amount * 100) < 2000) {
    return { error: "Enter a payment amount of at least £20.00." };
  }

  const paymentAction = isLender
    ? readText(formData, "paymentAction")
    : "record";
  if (!["record", "lend"].includes(paymentAction)) {
    return { error: "Select a valid payment action." };
  }

  const paymentType = readText(formData, "paymentType");
  const canUseVirtual =
    Boolean(loan.virtual_account) &&
    (isBorrower || (isLender && paymentAction === "record"));
  if (
    !paymentTypes.includes(paymentType) &&
    !(canUseVirtual && paymentType === "Virtual")
  ) {
    return { error: "Select a valid payment method." };
  }

  const payments = await getLoanPayments(supabase, loan.id, "amount");
  const totalPaid = payments.reduce(
    (total, payment) => total + Number(payment.amount || 0),
    0
  );
  const balance = Math.max(Number(loan.total_amount) - totalPaid, 0);
  if (
    isBorrower &&
    Math.round(amount * 100) > Math.round(balance * 100)
  ) {
    return { error: "The payment cannot be greater than the remaining balance." };
  }

  const signedAmount =
    isLender && paymentAction === "lend" ? -amount : amount;
  const remainingBalance = Math.max(
    Number(loan.total_amount) - totalPaid - signedAmount,
    0
  );
  const note = readText(formData, "note").slice(0, 500);
  const { error: insertError } = await supabase.from("payments").insert({
    loan_id: loan.id,
    amount: signedAmount,
    note,
    paid_by: user.email,
    type: paymentType,
  });

  if (insertError) {
    throw insertError;
  }

  const shouldNotify = isBorrower || formData.get("sendNotification") === "on";
  let warning = null;
  if (shouldNotify) {
    const username =
      user.user_metadata?.display_name || user.email.split("@")[0];
    const escapedNote = escapeHtml(note || "No additional notes provided.");
    let subject;
    let html;
    let recipient;

    if (isLender) {
      recipient = loan.borrower_email;
      if (paymentAction === "lend") {
        subject = "New loan payment recorded by lender";
        html = `<h1>Payment Recorded</h1><p><strong>${escapeHtml(
          username
        )}</strong> has lent an additional <strong>${escapeHtml(
          formatMoney(amount, loan.currency)
        )}</strong>.</p>`;
      } else {
        subject = "Payment recorded by lender";
        html = `<h1>Payment Recorded</h1><p>A payment of <strong>${escapeHtml(
          formatMoney(amount, loan.currency)
        )}</strong> has been recorded towards the loan.</p>`;
      }
    } else {
      recipient = loan.lender_email;
      subject = "New loan payment received";
      html = `<h1>Payment Received</h1><p><strong>${escapeHtml(
        username
      )}</strong> has made a payment of <strong>${escapeHtml(
        formatMoney(amount, loan.currency)
      )}</strong> towards the loan.</p>${
        paymentType === "Virtual"
          ? "<p>The payment has been set aside in your virtual account.</p>"
          : ""
      }`;
    }

    warning = await notifyAfterSave(
      () => ({
        to: recipient,
        subject,
        html: `${html}<p><strong>Payment method:</strong> ${escapeHtml(
          paymentType
        )}</p><p><em>Note:</em> ${escapedNote}</p>${loanEmailSummary(
          remainingBalance,
          loan.currency
        )}`,
      }),
      "Payment notification"
    );
  }

  revalidatePath("/dashboard");
  return {
    message: warning
      ? "Payment recorded. The email notification failed."
      : "Payment recorded successfully.",
    warning,
  };
}

export async function requestWithdrawal(_previousState, formData) {
  const context = await getLoanContext(formData);
  if (context.error) {
    return { error: context.error };
  }

  const { supabase, user, loan, isLender } = context;
  if (!isLender || !loan.virtual_account) {
    return { error: "Only the lender can request a virtual-account withdrawal." };
  }

  const amount = parseAmount(readText(formData, "amount"));
  if (amount === null || amount <= 0) {
    return { error: "Enter a valid withdrawal amount." };
  }

  const virtualBalance = await getVirtualBalance(supabase, loan.id);
  if (Math.round(amount * 100) > Math.round(virtualBalance * 100)) {
    return { error: "The withdrawal is greater than the available balance." };
  }

  const remainingBalance = Math.max(
    Number(loan.total_amount) -
      (await getLoanPayments(supabase, loan.id, "amount")).reduce(
        (total, payment) => total + Number(payment.amount || 0),
        0
      ),
    0
  );
  const note = readText(formData, "note").slice(0, 500);
  const { error: insertError } = await supabase.from("withdrawals").insert({
    loan_id: loan.id,
    amount,
    status: "pending",
    requested_by: user.email,
    note,
  });

  if (insertError) {
    throw insertError;
  }

  const username =
    user.user_metadata?.display_name || user.email.split("@")[0];
  const warning = await notifyAfterSave(
    () => ({
      to: loan.borrower_email,
      subject: "Virtual-account withdrawal requested",
      html: `<p>${escapeHtml(
        username
      )} requested a virtual-account withdrawal of <strong>${escapeHtml(
        formatMoney(amount, loan.currency)
      )}</strong>. You have 14 days to issue the withdrawal.</p>${loanEmailSummary(
        remainingBalance,
        loan.currency
      )}`,
    }),
    "Withdrawal request notification"
  );

  revalidatePath("/dashboard");
  return {
    message: warning
      ? "Withdrawal requested. The email notification failed."
      : "Withdrawal requested successfully.",
    warning,
  };
}

export async function confirmWithdrawal(_previousState, formData) {
  const context = await getLoanContext(formData);
  if (context.error) {
    return { error: context.error };
  }

  const { supabase, user, loan, isBorrower } = context;
  if (!isBorrower || !loan.virtual_account) {
    return { error: "Only the borrower can record a withdrawal." };
  }

  const withdrawalId = readText(formData, "withdrawalId");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      withdrawalId
    )
  ) {
    return { error: "Select a valid pending withdrawal." };
  }

  const { data: withdrawal, error: withdrawalError } = await supabase
    .from("withdrawals")
    .select("id,amount,status")
    .eq("id", withdrawalId)
    .eq("loan_id", loan.id)
    .eq("status", "pending")
    .maybeSingle();

  if (withdrawalError) {
    throw withdrawalError;
  }
  if (!withdrawal) {
    return { error: "This withdrawal has already been recorded." };
  }

  const virtualBalance = await getVirtualBalance(supabase, loan.id);
  if (
    Math.round(Number(withdrawal.amount) * 100) >
    Math.round(virtualBalance * 100)
  ) {
    return {
      error: "This withdrawal is greater than the available virtual balance.",
    };
  }

  const remainingBalance = Math.max(
    Number(loan.total_amount) -
      (await getLoanPayments(supabase, loan.id, "amount")).reduce(
        (total, payment) => total + Number(payment.amount || 0),
        0
      ),
    0
  );
  const { data: updatedWithdrawal, error: updateError } = await supabase
    .from("withdrawals")
    .update({ status: "confirmed", confirmed_by: user.email })
    .eq("id", withdrawal.id)
    .eq("loan_id", loan.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (updateError) {
    throw updateError;
  }
  if (!updatedWithdrawal) {
    return {
      error: "This withdrawal is no longer pending. Refresh and try again.",
    };
  }

  const username =
    user.user_metadata?.display_name || user.email.split("@")[0];
  const warning = await notifyAfterSave(
    () => ({
      to: loan.lender_email,
      subject: "Virtual-account withdrawal recorded",
      html: `<p>${escapeHtml(
        username
      )} recorded a virtual-account withdrawal of <strong>${escapeHtml(
        formatMoney(Number(withdrawal.amount), loan.currency)
      )}</strong>.</p>${loanEmailSummary(remainingBalance, loan.currency)}`,
    }),
    "Withdrawal confirmation notification"
  );

  revalidatePath("/dashboard");
  return {
    message: warning
      ? "Withdrawal recorded. The email notification failed."
      : "Withdrawal recorded successfully.",
    warning,
  };
}

export async function updatePassword(_previousState, formData) {
  const password = formData.get("newPassword");
  if (typeof password !== "string" || !password) {
    return { error: "Enter a new password." };
  }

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

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { error: error.message };
  }

  return {
    message: "Password updated. Log out and back in to use the new password.",
  };
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw error;
  }

  redirect("/");
}
