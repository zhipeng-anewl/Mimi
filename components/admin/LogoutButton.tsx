"use client";

import { useState } from "react";

interface CsrfPayload {
  data?: {
    csrfToken?: string;
  };
}

function readCsrfToken(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const token = (payload as CsrfPayload).data?.csrfToken;

  return typeof token === "string" ? token : null;
}

export function LogoutButton() {
  const [submitting, setSubmitting] = useState(false);

  async function handleLogout() {
    setSubmitting(true);

    try {
      const csrfResponse = await fetch("/api/admin/v1/auth/csrf");
      const csrfPayload: unknown = await csrfResponse.json();
      const csrfToken = readCsrfToken(csrfPayload);

      await fetch("/api/admin/v1/auth/logout", {
        method: "POST",
        headers:
          csrfToken === null ? {} : { "x-csrf-token": csrfToken },
      });
    } finally {
      window.location.assign("/admin/login");
    }
  }

  return (
    <button
      className="rounded-full border border-border px-4 py-2 text-sm font-medium disabled:opacity-60"
      disabled={submitting}
      onClick={handleLogout}
      type="button"
    >
      {submitting ? "退出中…" : "退出登录"}
    </button>
  );
}
