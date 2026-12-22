import Link from "next/link";
import { redirect } from "next/navigation";

import { ChangePasswordForm } from "@/components/admin/ChangePasswordForm";
import { LogoutButton } from "@/components/admin/LogoutButton";
import { getAdminSessionFromCookies } from "@/lib/modules/auth/admin-session";
import { permissionsForAdminRole } from "@/lib/modules/auth/permissions";

export const dynamic = "force-dynamic";

function SetupNotice() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
      <div className="rounded-3xl border border-border bg-white p-8 shadow-sm">
        <p className="text-xs font-medium tracking-[0.2em] text-muted uppercase">
          Setup required
        </p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">
          管理后台尚未完成配置
        </h1>
        <p className="mt-3 text-sm leading-7 text-muted">
          请先配置 `DATABASE_URL`、管理员 MFA 密钥，并完成管理员初始化，然后刷新此页面。
        </p>
      </div>
    </main>
  );
}

export default async function AdminDashboardPage() {
  let session: Awaited<ReturnType<typeof getAdminSessionFromCookies>> = null;
  let setupFailed = false;

  try {
    session = await getAdminSessionFromCookies();
  } catch {
    setupFailed = true;
  }

  if (setupFailed) {
    return <SetupNotice />;
  }

  if (session === null) {
    redirect("/admin/login");
  }

  const permissions = permissionsForAdminRole(session.admin.adminRole);

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-8 px-6 py-12">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-[0.2em] text-muted uppercase">
            Mimi Admin
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            运营工作台
          </h1>
          <p className="mt-2 text-sm text-muted">
            {session.admin.username} · {session.admin.adminRole} · 会话至{" "}
            {session.expiresAt.toLocaleString("zh-CN", {
              timeZone: "Asia/Shanghai",
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            className="rounded-full border border-border px-4 py-2 text-sm font-medium"
            href="/admin/couriers"
          >
            配送员审核
          </Link>
          <Link
            className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground"
            href="/admin/merchants"
          >
            商家审核
          </Link>
          <LogoutButton />
        </div>
      </header>

      {session.admin.mustChangePassword ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <p>当前账号仍使用初始化密码，请先修改密码。</p>
          <ChangePasswordForm />
        </section>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2">
        <article className="rounded-2xl border border-border bg-white p-6">
          <h2 className="font-semibold">阶段 A 模块</h2>
          <ul className="mt-4 space-y-3 text-sm text-muted">
            <li className="flex justify-between gap-4">
              <span>管理员认证与 TOTP</span>
              <span className="text-accent">已接入</span>
            </li>
            <li className="flex justify-between gap-4">
              <span>平台配置读取</span>
              <span className="text-accent">已接入</span>
            </li>
            <li className="flex justify-between gap-4">
              <span>区域、楼栋、地址 Schema</span>
              <span className="text-accent">已建立</span>
            </li>
            <li className="flex justify-between gap-4">
              <span>订单与配送状态机</span>
              <span className="text-accent">已建立</span>
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-border bg-white p-6">
          <h2 className="font-semibold">当前权限</h2>
          <p className="mt-2 text-sm text-muted">
            共 {permissions.length} 项权限。
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {permissions.map((permission) => (
              <span
                className="rounded-full bg-background px-3 py-1 text-xs text-muted"
                key={permission}
              >
                {permission}
              </span>
            ))}
          </div>
        </article>
      </section>

      <section className="rounded-2xl border border-dashed border-border p-6 text-sm leading-7 text-muted">
        下一阶段：微信登录、地址管理、商家审核、平台配置管理和首个交易垂直切片。
      </section>
    </main>
  );
}
