"use client";

import { useState, type FormEvent } from "react";

interface ErrorPayload {
  error?: {
    message?: string;
  };
}

function readErrorMessage(payload: unknown): string {
  if (typeof payload !== "object" || payload === null) {
    return "登录失败，请稍后重试";
  }

  const error = (payload as ErrorPayload).error;

  return typeof error?.message === "string"
    ? error.message
    : "登录失败，请稍后重试";
}

export default function AdminLoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/admin/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password, totpCode }),
      });

      const payload: unknown = await response.json();

      if (!response.ok) {
        setError(readErrorMessage(payload));
        return;
      }

      window.location.assign("/admin");
    } catch {
      setError("网络异常，请检查连接后重试");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-16">
      <div className="rounded-3xl border border-border bg-white p-8 shadow-sm">
        <p className="text-xs font-medium tracking-[0.2em] text-muted uppercase">
          Mimi Admin
        </p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">
          管理后台登录
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          使用管理员用户名、密码和动态验证码登录。敏感操作还会要求二次认证。
        </p>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          <label className="block">
            <span className="text-sm font-medium">用户名</span>
            <input
              autoComplete="username"
              className="mt-2 w-full rounded-xl border border-border bg-background px-4 py-3 outline-none focus:border-accent"
              onChange={(event) => setUsername(event.target.value)}
              required
              value={username}
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">密码</span>
            <input
              autoComplete="current-password"
              className="mt-2 w-full rounded-xl border border-border bg-background px-4 py-3 outline-none focus:border-accent"
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">TOTP 动态验证码</span>
            <input
              autoComplete="one-time-code"
              className="mt-2 w-full rounded-xl border border-border bg-background px-4 py-3 tracking-[0.4em] outline-none focus:border-accent"
              inputMode="numeric"
              maxLength={6}
              onChange={(event) => setTotpCode(event.target.value)}
              pattern="[0-9]{6}"
              placeholder="000000"
              required
              value={totpCode}
            />
          </label>

          {error !== null ? (
            <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          ) : null}

          <button
            className="w-full rounded-xl bg-accent px-4 py-3 text-sm font-medium text-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
            disabled={submitting}
            type="submit"
          >
            {submitting ? "登录中…" : "登录"}
          </button>
        </form>
      </div>
    </main>
  );
}
