import Link from "next/link";
import { redirect } from "next/navigation";

import { CourierReviewPanel } from "@/components/admin/CourierReviewPanel";
import { getAdminSessionFromCookies } from "@/lib/modules/auth/admin-session";
import { hasAdminPermission } from "@/lib/modules/auth/permissions";

export const dynamic = "force-dynamic";

export default async function AdminCouriersPage() {
  let session: Awaited<ReturnType<typeof getAdminSessionFromCookies>> = null;

  try {
    session = await getAdminSessionFromCookies();
  } catch {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
        <div className="rounded-3xl border border-border bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-semibold">管理后台尚未完成配置</h1>
          <p className="mt-3 text-sm text-muted">
            请先配置数据库和管理员 MFA 密钥。
          </p>
        </div>
      </main>
    );
  }

  if (session === null) {
    redirect("/admin/login");
  }

  if (!hasAdminPermission(session.admin.adminRole, "courier:review")) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
        <div className="rounded-3xl border border-border bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-semibold">无配送员审核权限</h1>
          <p className="mt-3 text-sm text-muted">
            当前管理员角色不能审核配送员。
          </p>
          <Link
            className="mt-6 inline-flex rounded-full border border-border px-4 py-2 text-sm font-medium"
            href="/admin"
          >
            返回工作台
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-8 px-6 py-12">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-[0.2em] text-muted uppercase">
            Mimi Admin
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            配送员审核
          </h1>
          <p className="mt-2 text-sm text-muted">
            查看申请人的姓名、电话、学号、学校、学院和专业，通过后即可接单。
          </p>
        </div>
        <Link
          className="rounded-full border border-border px-4 py-2 text-sm font-medium"
          href="/admin"
        >
          返回工作台
        </Link>
      </header>

      <CourierReviewPanel />
    </main>
  );
}
