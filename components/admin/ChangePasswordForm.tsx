"use client";

import { useState, type FormEvent } from "react";

interface CsrfPayload {
  data?: {
    csrfToken?: string;
  };
}

interface ErrorPayload {
  error?: {
    message?: string;
  };
}

function readCsrfToken(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const token = (payload as CsrfPayload).data?.csrfToken;

  return typeof token === "string" ? token : null;
}

function readErrorMessage(payload: unknown): string {
  if (typeof payload !== "object" || payload === null) {
    return "修改失败，请稍后重试";
  }

  const message = (payload as ErrorPayload).error?.message;

  return typeof message === "string" ? message : "修改失败，请稍后重试";
}

export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (newPassword.length < 12) {
      setError("新密码至少需要 12 位");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("两次输入的新密码不一致");
      return;
    }

    setSubmitting(true);

    try {
      const csrfResponse = await fetch("/api/admin/v1/auth/csrf");
      const csrfPayload: unknown = await csrfResponse.json();
      const csrfToken = readCsrfToken(csrfPayload);

      if (!csrfResponse.ok || csrfToken === null) {
        setError(readErrorMessage(csrfPayload));
        return;
      }

      const response = await fetch("/api/admin/v1/auth/password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const payload: unknown = await response.json();

      if (!response.ok) {
        setError(readErrorMessage(payload));
        return;
      }

      window.location.reload();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      className="mt-4 grid gap-3 md:grid-cols-3"
      onSubmit={handleSubmit}
    >
      <input
        autoComplete="current-password"
        className="rounded-xl border border-amber-200 bg-white px-4 py-3 text-sm outline-none focus:border-amber-500"
        onChange={(event) => setCurrentPassword(event.target.value)}
        placeholder="当前密码"
        required
        type="password"
        value={currentPassword}
      />
      <input
        autoComplete="new-password"
        className="rounded-xl border border-amber-200 bg-white px-4 py-3 text-sm outline-none focus:border-amber-500"
        onChange={(event) => setNewPassword(event.target.value)}
        placeholder="新密码（至少 12 位）"
        required
        type="password"
        value={newPassword}
      />
      <input
        autoComplete="new-password"
        className="rounded-xl border border-amber-200 bg-white px-4 py-3 text-sm outline-none focus:border-amber-500"
        onChange={(event) => setConfirmPassword(event.target.value)}
        placeholder="再次输入新密码"
        required
        type="password"
        value={confirmPassword}
      />
      <div className="md:col-span-3">
        {error !== null ? (
          <p className="mb-3 text-sm text-red-700">{error}</p>
        ) : null}
        <button
          className="rounded-xl bg-amber-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          {submitting ? "修改中…" : "修改密码"}
        </button>
      </div>
    </form>
  );
}
