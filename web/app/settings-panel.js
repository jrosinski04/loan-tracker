"use client";

import { useActionState, useEffect, useRef } from "react";
import { signOut, updatePassword } from "./actions";

export default function SettingsPanel({ username }) {
  const [state, formAction, pending] = useActionState(updatePassword, null);
  const settingsRef = useRef(null);

  useEffect(() => {
    function closeOnOutsideClick(event) {
      const settings = settingsRef.current;
      if (settings?.open && !settings.contains(event.target)) {
        settings.open = false;
      }
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
    };
  }, []);

  return (
    <details className="settings-menu" ref={settingsRef}>
      <summary
        aria-label={`Open settings for ${username}`}
        className="status-pill"
      >
        <span className="status-dot" aria-hidden="true" />
        {username}
      </summary>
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
