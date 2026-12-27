"use client";

import { useActionState } from "react";
import { signOut, updatePassword } from "./actions";

export default function SettingsPanel() {
  const [state, formAction, pending] = useActionState(updatePassword, null);

  return (
    <details className="settings-menu">
      <summary className="secondary-button">Settings</summary>
      <div className="settings-content">
        <h2>Update password</h2>
        <form action={formAction} className="loan-action-form">
          <label>
            New password
            <input
              autoComplete="new-password"
              minLength="6"
              name="newPassword"
              required
              type="password"
            />
          </label>
          {state?.error ? (
            <p className="form-message form-message-error" role="alert">
              {state.error}
            </p>
          ) : null}
          {state?.message ? (
            <p className="form-message form-message-success" role="status">
              {state.message}
            </p>
          ) : null}
          <button className="primary-button" disabled={pending} type="submit">
            {pending ? "Updating..." : "Save password"}
          </button>
        </form>
        <form action={signOut} className="logout-form">
          <button className="secondary-button" type="submit">
            Log out
          </button>
        </form>
      </div>
    </details>
  );
}
