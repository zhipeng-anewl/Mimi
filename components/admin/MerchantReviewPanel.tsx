"use client";

import { useEffect, useState, type FormEvent } from "react";

interface MerchantAdminView {
  id: string;
  name: string;
  description: string;
  status: string;
  acceptingOrders: boolean;
  prepMinutes: number;
  minOrderCents: number;
  packFeeCents: number;
  contactPhoneMasked: string;
  ownerUserId: string | null;
  ownerDisplayName: string | null;
}

interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

interface ApiDataPayload<T> {
  data?: T;
}

function readData<T>(payload: unknown): T | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const data = (payload as ApiDataPayload<T>).data;
  return data ?? null;
}

function readError(payload: unknown): { code: string; message: string } {
  if (typeof payload !== "object" || payload === null) {
    return { code: "REQUEST_FAILED", message: "请求失败" };
  }

  const error = (payload as ApiErrorPayload).error;

  return {
    code: error?.code ?? "REQUEST_FAILED",
    message: error?.message ?? "请求失败",
  };
}

function formatMoney(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`;
}

function statusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "待审核";
    case "active":
      return "已通过";
    case "rejected":
      return "已拒绝";
    case "suspended":
      return "已暂停";
    case "closed":
      return "已关闭";
    default:
      return status;
  }
}

function statusClass(status: string): string {
  switch (status) {
    case "active":
      return "bg-emerald-50 text-emerald-700";
    case "pending":
      return "bg-amber-50 text-amber-700";
    case "rejected":
      return "bg-red-50 text-red-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

export function MerchantReviewPanel() {
  const [merchants, setMerchants] = useState<MerchantAdminView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [reauthRequired, setReauthRequired] = useState(false);
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [reauthing, setReauthing] = useState(false);
  const [reauthError, setReauthError] = useState<string | null>(null);

  async function loadMerchants() {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/admin/v1/merchants");
      const payload: unknown = await response.json();

      if (!response.ok) {
        setError(readError(payload).message);
        return;
      }

      const data = readData<{ merchants: MerchantAdminView[] }>(payload);
      setMerchants(data?.merchants ?? []);
    } catch {
      setError("无法连接服务端");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMerchants();
  }, []);

  async function fetchCsrfToken(): Promise<string> {
    const response = await fetch("/api/admin/v1/auth/csrf");
    const payload: unknown = await response.json();

    if (!response.ok) {
      throw new Error(readError(payload).message);
    }

    const data = readData<{ csrfToken: string }>(payload);

    if (data?.csrfToken === undefined) {
      throw new Error("无法获取 CSRF Token");
    }

    return data.csrfToken;
  }

  async function performAction(
    merchantId: string,
    action: "approve" | "reject" | "suspend",
    reason?: string,
  ) {
    setActionId(merchantId);
    setError(null);

    try {
      const csrfToken = await fetchCsrfToken();
      const response = await fetch(
        `/api/admin/v1/merchants/${merchantId}/${action}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-csrf-token": csrfToken,
          },
          body: JSON.stringify(action === "reject" || action === "suspend" ? { reason } : {}),
        },
      );
      const payload: unknown = await response.json();

      if (!response.ok) {
        const apiError = readError(payload);

        if (apiError.code === "REAUTH_REQUIRED") {
          setReauthRequired(true);
          setError("该操作需要重新验证密码和动态验证码");
          return;
        }

        setError(apiError.message);
        return;
      }

      await loadMerchants();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "操作失败",
      );
    } finally {
      setActionId(null);
    }
  }

  async function handleReauth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReauthing(true);
    setReauthError(null);

    try {
      const csrfToken = await fetchCsrfToken();
      const response = await fetch("/api/admin/v1/auth/reauth", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({ password, totpCode }),
      });
      const payload: unknown = await response.json();

      if (!response.ok) {
        setReauthError(readError(payload).message);
        return;
      }

      setReauthRequired(false);
      setPassword("");
      setTotpCode("");
      setError(null);
    } catch {
      setReauthError("重新认证失败，请检查网络");
    } finally {
      setReauthing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">商家审核</h2>
          <p className="mt-1 text-sm text-muted">
            审核通过后，商家会获得 `merchant` 角色并出现在小程序商家列表。
          </p>
        </div>
        <button
          className="rounded-full border border-border px-4 py-2 text-sm font-medium"
          onClick={() => void loadMerchants()}
          type="button"
        >
          刷新
        </button>
      </div>

      {error !== null ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {reauthRequired ? (
        <form
          className="rounded-2xl border border-amber-200 bg-amber-50 p-5"
          onSubmit={handleReauth}
        >
          <h3 className="font-semibold text-amber-900">敏感操作二次认证</h3>
          <p className="mt-1 text-sm text-amber-800">
            请输入当前管理员密码和 TOTP 动态验证码，然后重新点击审核操作。
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <input
              autoComplete="current-password"
              className="rounded-xl border border-amber-200 bg-white px-4 py-3 text-sm"
              onChange={(event) => setPassword(event.target.value)}
              placeholder="当前密码"
              required
              type="password"
              value={password}
            />
            <input
              autoComplete="one-time-code"
              className="rounded-xl border border-amber-200 bg-white px-4 py-3 text-sm tracking-[0.3em]"
              inputMode="numeric"
              maxLength={6}
              onChange={(event) => setTotpCode(event.target.value)}
              placeholder="6 位动态验证码"
              required
              value={totpCode}
            />
          </div>
          {reauthError !== null ? (
            <p className="mt-3 text-sm text-red-700">{reauthError}</p>
          ) : null}
          <button
            className="mt-4 rounded-xl bg-amber-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            disabled={reauthing}
            type="submit"
          >
            {reauthing ? "认证中…" : "完成二次认证"}
          </button>
        </form>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted">加载商家列表…</p>
      ) : merchants.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted">
          暂无商家申请
        </p>
      ) : (
        <div className="grid gap-4">
          {merchants.map((merchant) => (
            <article
              className="rounded-2xl border border-border bg-white p-6"
              key={merchant.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold">{merchant.name}</h3>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${statusClass(merchant.status)}`}
                    >
                      {statusLabel(merchant.status)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-muted">
                    {merchant.description || "暂无介绍"}
                  </p>
                </div>
                <div className="text-right text-sm text-muted">
                  <p>店主：{merchant.ownerDisplayName ?? merchant.ownerUserId ?? "未绑定"}</p>
                  <p className="mt-1">联系电话：{merchant.contactPhoneMasked}</p>
                </div>
              </div>

              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-muted">预计出餐</dt>
                  <dd className="mt-1 font-medium">{merchant.prepMinutes} 分钟</dd>
                </div>
                <div>
                  <dt className="text-muted">起送价</dt>
                  <dd className="mt-1 font-medium">{formatMoney(merchant.minOrderCents)}</dd>
                </div>
                <div>
                  <dt className="text-muted">打包费</dt>
                  <dd className="mt-1 font-medium">{formatMoney(merchant.packFeeCents)}</dd>
                </div>
                <div>
                  <dt className="text-muted">营业状态</dt>
                  <dd className="mt-1 font-medium">
                    {merchant.acceptingOrders ? "接单中" : "休息中"}
                  </dd>
                </div>
              </dl>

              <div className="mt-5 flex flex-wrap gap-2">
                {merchant.status !== "active" ? (
                  <button
                    className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground disabled:opacity-60"
                    disabled={actionId === merchant.id}
                    onClick={() => void performAction(merchant.id, "approve")}
                    type="button"
                  >
                    通过审核
                  </button>
                ) : (
                  <button
                    className="rounded-full border border-red-200 px-4 py-2 text-sm font-medium text-red-700 disabled:opacity-60"
                    disabled={actionId === merchant.id}
                    onClick={() => {
                      if (window.confirm(`确定暂停 ${merchant.name} 吗？`)) {
                        void performAction(merchant.id, "suspend");
                      }
                    }}
                    type="button"
                  >
                    暂停营业
                  </button>
                )}

                {merchant.status !== "rejected" ? (
                  <button
                    className="rounded-full border border-border px-4 py-2 text-sm font-medium disabled:opacity-60"
                    disabled={actionId === merchant.id}
                    onClick={() => {
                      const reason = window.prompt(
                        `请输入拒绝 ${merchant.name} 的原因`,
                        "资料不完整",
                      );

                      if (reason !== null) {
                        void performAction(merchant.id, "reject", reason);
                      }
                    }}
                    type="button"
                  >
                    拒绝
                  </button>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
