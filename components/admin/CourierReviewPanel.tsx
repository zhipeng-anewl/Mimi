"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

interface CourierProfileView {
  id: string;
  userId: string;
  status: string;
  realName: string | null;
  phone: string | null;
  studentNo: string | null;
  school: string | null;
  college: string | null;
  major: string | null;
  createdAt: string;
}

interface CourierAdminView {
  courier: CourierProfileView;
  displayName: string | null;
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

type StatusFilter = "all" | "pending" | "approved" | "suspended";

function readData<T>(payload: unknown): T | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  return (payload as ApiDataPayload<T>).data ?? null;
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

function statusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "待审核";
    case "approved":
      return "已通过";
    case "suspended":
      return "已暂停";
    default:
      return status;
  }
}

function statusClass(status: string): string {
  switch (status) {
    case "approved":
      return "bg-emerald-50 text-emerald-700";
    case "pending":
      return "bg-amber-50 text-amber-700";
    case "suspended":
      return "bg-red-50 text-red-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function formatTime(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("zh-CN", { hour12: false });
}

function orDash(value: string | null): string {
  return value === null || value.trim().length === 0 ? "—" : value;
}

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "pending", label: "待审核" },
  { key: "approved", label: "已通过" },
  { key: "suspended", label: "已暂停" },
  { key: "all", label: "全部" },
];

export function CourierReviewPanel() {
  const [couriers, setCouriers] = useState<CourierAdminView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("pending");
  const [reauthRequired, setReauthRequired] = useState(false);
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [reauthing, setReauthing] = useState(false);
  const [reauthError, setReauthError] = useState<string | null>(null);

  async function loadCouriers() {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/admin/v1/couriers");
      const payload: unknown = await response.json();

      if (!response.ok) {
        setError(readError(payload).message);
        return;
      }

      const data = readData<{ couriers: CourierAdminView[] }>(payload);
      setCouriers(data?.couriers ?? []);
    } catch {
      setError("无法连接服务端");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCouriers();
  }, []);

  const visible = useMemo(
    () =>
      filter === "all"
        ? couriers
        : couriers.filter((item) => item.courier.status === filter),
    [couriers, filter],
  );

  const pendingCount = couriers.filter(
    (item) => item.courier.status === "pending",
  ).length;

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
    courierId: string,
    action: "approve" | "suspend",
  ) {
    setActionId(courierId);
    setError(null);

    try {
      const csrfToken = await fetchCsrfToken();
      const response = await fetch(
        `/api/admin/v1/couriers/${courierId}/${action}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-csrf-token": csrfToken,
          },
          body: JSON.stringify({}),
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

      await loadCouriers();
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
          <h2 className="text-xl font-semibold">配送员审核</h2>
          <p className="mt-1 text-sm text-muted">
            审核通过后，骑手会获得 `courier` 角色并可接单；当前待审核{" "}
            {pendingCount} 人。
          </p>
        </div>
        <button
          className="rounded-full border border-border px-4 py-2 text-sm font-medium"
          onClick={() => void loadCouriers()}
          type="button"
        >
          刷新
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            className={
              filter === item.key
                ? "rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground"
                : "rounded-full border border-border px-4 py-2 text-sm font-medium"
            }
            key={item.key}
            onClick={() => setFilter(item.key)}
            type="button"
          >
            {item.label}
            {item.key === "pending" && pendingCount > 0
              ? ` (${pendingCount})`
              : ""}
          </button>
        ))}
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
            className="mt-4 rounded-full bg-accent px-5 py-2 text-sm font-medium text-accent-foreground disabled:opacity-60"
            disabled={reauthing}
            type="submit"
          >
            {reauthing ? "验证中…" : "完成认证"}
          </button>
        </form>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted">加载中…</p>
      ) : error !== null ? null : visible.length === 0 ? (
        <p className="rounded-2xl border border-border bg-white px-5 py-8 text-center text-sm text-muted">
          当前筛选下没有申请记录。
        </p>
      ) : (
        <ul className="space-y-3">
          {visible.map(({ courier, displayName }) => (
            <li
              className="rounded-2xl border border-border bg-white p-5 shadow-sm"
              key={courier.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-semibold">
                    {orDash(courier.realName)}
                    <span className="ml-2 text-sm font-normal text-muted">
                      微信昵称：{orDash(displayName)}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    申请时间 {formatTime(courier.createdAt)}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${statusClass(courier.status)}`}
                >
                  {statusLabel(courier.status)}
                </span>
              </div>

              <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-muted">电话</dt>
                  <dd className="font-medium">{orDash(courier.phone)}</dd>
                </div>
                <div>
                  <dt className="text-muted">学号</dt>
                  <dd className="font-medium">{orDash(courier.studentNo)}</dd>
                </div>
                <div>
                  <dt className="text-muted">学校</dt>
                  <dd className="font-medium">{orDash(courier.school)}</dd>
                </div>
                <div>
                  <dt className="text-muted">学院</dt>
                  <dd className="font-medium">{orDash(courier.college)}</dd>
                </div>
                <div>
                  <dt className="text-muted">专业</dt>
                  <dd className="font-medium">{orDash(courier.major)}</dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap gap-2">
                {courier.status === "pending" ? (
                  <button
                    className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground disabled:opacity-60"
                    disabled={actionId === courier.id}
                    onClick={() => void performAction(courier.id, "approve")}
                    type="button"
                  >
                    {actionId === courier.id ? "处理中…" : "通过审核"}
                  </button>
                ) : null}
                {courier.status === "approved" ? (
                  <button
                    className="rounded-full border border-red-200 px-4 py-2 text-sm font-medium text-red-700 disabled:opacity-60"
                    disabled={actionId === courier.id}
                    onClick={() => void performAction(courier.id, "suspend")}
                    type="button"
                  >
                    {actionId === courier.id ? "处理中…" : "暂停配送资格"}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
