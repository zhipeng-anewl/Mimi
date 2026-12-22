# Mimi

面向高校宿舍区的餐饮配送平台。聚合食堂档口与周边小摊，支持学生在线选餐、宿舍地址管理、下单支付、订单跟踪，以及商家接单出餐、兼职骑手接单配送和管理员 Web 后台。

> 开发中项目：认证、地址、商家/菜单、下单支付、商家接单与配送任务等核心闭环已实现，售后、结算与部分运营功能仍在完善。

## 功能概览

- **学生端（原生微信小程序）**：微信登录、附近商家与菜单、宿舍地址（楼栋 / 楼层 / 房间）、本地购物车、下单与微信支付、订单列表与详情、取消待支付订单、接单前取消已支付订单。
- **商家端（小程序分包）**：入驻申请、工作台（订单统计 / 商品管理）、商品与 SKU 管理、库存与售罄、接单 / 拒单 / 出餐、商家自配送。
- **配送端（小程序分包）**：骑手申请、在线状态、任务池、接单 / 取餐 / 配送 / 送达、异常上报、配送记录。
- **管理后台（Next.js Web）**：管理员独立认证（密码 + TOTP + 二次认证）、商家审核、配送员审核、平台配置、订单与配送任务查看/改派。
- **服务端**：Next.js App Router API、模块化单体架构、Drizzle ORM + PostgreSQL、微信支付服务商模式适配器与开发模拟适配器、定时任务受保护入口。

## 技术栈

| 部分 | 技术 |
| --- | --- |
| 微信小程序 | 原生小程序、WXML / WXSS、TypeScript 严格模式、`wx.request` |
| Web 管理后台与 API | Next.js 16 (App Router)、TypeScript 严格模式、Tailwind CSS 4 |
| 数据库 | Drizzle ORM + PostgreSQL（开发环境可使用 Neon） |
| 对象存储 | Neon Object Storage（预留） |
| 测试 | Vitest |
| 包管理 | pnpm |

## 目录结构

```text
app/                 Next.js 页面、Route Handlers、管理后台
components/          管理后台可复用 UI 组件
miniprogram/         原生微信小程序（学生端主包 + 商家/配送分包）
lib/
  db/                Drizzle Schema、迁移与数据库连接入口
  modules/           领域模块（auth/areas/addresses/merchants/catalog/orders/
                     payments/delivery/config/notifications/audit/bootstrap/privacy）
  http/              API 错误映射、响应封装、请求校验、任务签名
  shared/            金额、错误、ID 等无业务状态工具
drizzle/             生成的 SQL 迁移
scripts/             迁移、种子、管理员创建与闭环验证脚本
tests/               Vitest 单元测试
```

跨模块协作只调用对方 `service.ts` 公开方法，禁止导入其他模块的 `repository.ts`。

## 快速开始

环境要求：Node.js >= 22、pnpm >= 10、一个 PostgreSQL 数据库（如 Neon）。

```bash
pnpm install
cp .env.example .env.local
```

至少配置以下环境变量（其余见 `.env.example`）：

- `DATABASE_URL`
- `SESSION_SECRET`、`ADMIN_SESSION_SECRET`
- `ADMIN_MFA_SECRET_KEYS`、`ADMIN_MFA_ACTIVE_VERSION`
- `PII_ENCRYPTION_KEYS`、`PII_ENCRYPTION_ACTIVE_VERSION`

生成 32 字节 Base64 密钥：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

初始化数据库、示例区域与管理员：

```bash
pnpm db:migrate
pnpm seed:area
ADMIN_BOOTSTRAP_USERNAME=admin \
ADMIN_BOOTSTRAP_PASSWORD='replace-with-strong-password' \
pnpm admin:create
```

`admin:create` 会输出一次 TOTP 绑定 URI 和密钥，请立即保存到认证器。初始化完成后请修改初始密码。

启动开发服务：

```bash
pnpm dev
```

### 示例区域数据

`pnpm seed:area` 会写入一组示例校区与宿舍区数据（示例大学示例校区 / 示例公寓，11 栋楼及楼层房间目录），用于本地开发和演示。它不是任何真实院校的数据；如需适配自己的校区，请修改 [lib/modules/areas/catalog.ts](lib/modules/areas/catalog.ts) 及小程序页面中的展示文案。

### 演示数据

```bash
pnpm seed:demo
```

会创建一个示例档口和 5 个示例商品，并绑定到独立的“演示店主”账号，方便测试商家与下单流程。

## 环境变量

复制 `.env.example` 为 `.env.local` 后按需填写，**不要提交 `.env.local` 或任何真实密钥**。主要变量：

- `DATABASE_URL`：PostgreSQL 连接串。
- `SESSION_SECRET` / `ADMIN_SESSION_SECRET`：会话签名密钥。
- `ADMIN_MFA_SECRET_KEYS` / `ADMIN_MFA_ACTIVE_VERSION`：管理员 TOTP 密钥加密密钥环。
- `PII_ENCRYPTION_KEYS` / `PII_ENCRYPTION_ACTIVE_VERSION`：手机号等个人信息加密密钥环。
- `WECHAT_APP_ID` / `WECHAT_APP_SECRET`：微信小程序登录凭据（仅服务端使用）。
- `WECHAT_PAY_*`：微信支付服务商模式配置（生产环境必需）。
- `INTERNAL_JOB_SECRET`：内部定时任务 HMAC 签名密钥。
- `APP_BASE_URL`：服务公开访问地址。

## 微信小程序联调

小程序源码位于 [miniprogram/](miniprogram/)，用微信开发者工具打开 `miniprogram/` 目录。

- `project.config.json` 默认使用测试号 `touristappid`，请替换为自己的小程序 AppID。
- API 地址在 [miniprogram/config/env.ts](miniprogram/config/env.ts) 中配置，默认 `http://127.0.0.1:3000`；真机联调需改为电脑的局域网 IP。请求层会自动探测 `/api/v1/health` 并选择可达地址，写操作不自动重试。
- 正式环境必须使用已备案的 HTTPS 域名，并移除所有本地 IP 候选。
- 更多说明见 [miniprogram/README.md](miniprogram/README.md)。

### 角色分层

小程序为单一应用，内部按角色分层导航：

- 学生端使用底部 tab（首页 / 订单 / 我的）；
- 商家与配送员工作台位于分包 `merchant/`、`courier/`，从「我的」按资质状态进入，未通过审核不可达；
- 登录页支持 `guide`（角色引导）与 `silent`（静默登录）两种模式，角色选择只决定登录后去向，不授予权限，权限始终由服务端按活动角色与资质状态校验。

## 管理后台

```text
/admin              运营工作台
/admin/login        管理员登录
/admin/merchants    商家审核
/admin/couriers     配送员审核
```

管理员使用独立账号、密码与 TOTP 登录；退款、审核等敏感操作需要 5 分钟内二次认证并写入审计日志。

## 支付说明

支付采用可替换适配器：

- **生产环境**：只使用微信支付服务商 v3 适配器，缺少商户配置时支付接口返回 503，不会回退到模拟支付。
- **开发环境**：默认使用模拟支付适配器（不接触真实资金），可通过 `WECHAT_PAY_SIMULATION=false` 切换为真实适配器联调。

**重要**：在微信支付服务商资质、特约商户开通、分账规则、小程序主体与商家资质等合规事项确认前，请勿开放真实交易。生产环境禁止使用模拟支付适配器。

## 常用命令

```bash
pnpm dev                     # 启动开发服务
pnpm build                   # Next.js 生产构建
pnpm typecheck               # 服务端 TypeScript 严格检查
pnpm typecheck:miniprogram   # 小程序 TypeScript 检查
pnpm test                    # Vitest 单元测试
pnpm db:generate             # 根据 Schema 生成迁移
pnpm db:migrate              # 执行迁移（读取 .env.local）
pnpm seed:area               # 写入示例校区与宿舍楼数据
pnpm seed:demo               # 写入演示商家、菜单和 SKU 库存
pnpm db:studio               # Drizzle Studio
pnpm admin:create            # 创建管理员并绑定 TOTP
pnpm verify:payment          # 开发环境支付闭环验证（需 pnpm dev 已启动）
pnpm verify:delivery         # 开发环境配送闭环验证（需 pnpm dev 已启动）
```

## 安全设计要点

- 管理员密码只保存 Argon2id 哈希；TOTP 密钥、用户手机号等敏感字段应用层 AES-256-GCM 加密存储，密钥支持版本轮换。
- 管理端写操作校验 CSRF Token 与会话，敏感操作要求二次认证；关键操作与状态事件在数据库事务内写入审计。
- 小程序使用 Bearer 会话令牌，服务端通过 `app_id + openid` 映射身份，不向客户端下发 openid、session_key 或任何密钥。
- 商家、配送员、骑手按活动角色与资质状态在服务端鉴权；任务池与商家视图对房间号、联系方式做脱敏或隐藏。
- 金额以最小货币单位整数计算；订单提交时保存商品、价格与地址快照。
- 日志与 API 响应不得输出密码、TOTP 密钥、openid、支付凭证或完整手机号。

## 声明

- 仓库内不包含任何真实用户数据、真实手机号、真实密钥或生产环境配置；示例数据与测试数据均为虚构占位内容。
- 本项目仅用于学习与技术交流；上线前请自行完成微信小程序审核、支付合规、食品安全、个人信息保护与数据存放合规等评估。
