import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-8 px-6 py-16">
      <div className="space-y-3">
        <p className="text-sm font-medium tracking-[0.2em] text-muted uppercase">
          Mimi
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          校园餐饮配送平台
        </h1>
        <p className="max-w-xl text-base leading-7 text-muted">
          当前已完成阶段 A 基础模块：管理员认证、微信登录、用户会话、固定区域地址、
          平台配置和领域状态机。小程序端与交易链路将在后续阶段接入。
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          className="rounded-full bg-accent px-5 py-3 text-sm font-medium text-accent-foreground"
          href="/admin/login"
        >
          进入管理后台
        </Link>
        <a
          className="rounded-full border border-border px-5 py-3 text-sm font-medium"
          href="/api/v1/health"
        >
          健康检查
        </a>
      </div>

      <dl className="grid gap-4 border-t border-border pt-6 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted">服务端</dt>
          <dd className="mt-1 font-medium">Next.js 16 Route Handlers</dd>
        </div>
        <div>
          <dt className="text-muted">数据层</dt>
          <dd className="mt-1 font-medium">Drizzle + PostgreSQL</dd>
        </div>
        <div>
          <dt className="text-muted">用户端</dt>
          <dd className="mt-1 font-medium">原生微信小程序（后续）</dd>
        </div>
      </dl>
    </main>
  );
}
