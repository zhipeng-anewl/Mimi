import Link from "next/link";
import { redirect } from "next/navigation";

import { MerchantReviewPanel } from "@/components/admin/MerchantReviewPanel";
import { getAdminSessionFromCookies } from "@/lib/modules/auth/admin-session";
import { hasAdminPermission } from "@/lib/modules/auth/permissions";

export const dynamic = "force-dynamic";

export default async function AdminMerchantsPage() {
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

  if (!hasAdminPermission(session.admin.adminRole, "merchant:review")) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
        <div className="rounded-3xl border border-border bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-semibold">无商家审核权限</h1>
          <p className="mt-3 text-sm text-muted">
            当前管理员角色不能审核商家。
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
            商家审核
          </h1>
          <p className="mt-2 text-sm text-muted">
            审核商家入驻申请，查看店主和店铺基础信息。
          </p>
        </div>
        <Link
          className="rounded-full border border-border px-4 py-2 text-sm font-medium"
          href="/admin"
        >
          返回工作台
        </Link>
      </header>

      <MerchantReviewPanel />
    </main>
  );
}
