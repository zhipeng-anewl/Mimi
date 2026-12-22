# Mimi 微信小程序

原生微信小程序端，当前包含：

- 微信登录（角色引导 / 静默登录两种入口）
- 学生端底部 tab：首页、订单、我的
- 首页商家列表、店铺菜单与 SKU 库存
- 本地购物车、结算和待支付订单
- 我的订单（进行中 / 已完成）
- 宿舍地址列表与编辑（栋 → 楼层 → 房间）
- 商家端：入驻申请、工作台、订单、菜单、库存
- 配送端：申请、上下线、任务池、取餐、配送、送达、异常

## 打开方式

1. 启动后端：

```bash
pnpm dev
```

2. 用微信开发者工具打开本目录（`miniprogram/`）：

```text
<项目根目录>/miniprogram
```

3. `project.config.json` 中默认使用测试号 `touristappid`，请按需在开发者工具中选择自己的 AppID。
4. 本地联调时保持 `urlCheck: false`，或在开发者工具中勾选“不校验合法域名”。

## API 地址

见 `config/env.ts`，默认指向本机开发服务：

```ts
export const API_BASE_URL_CANDIDATES = ["http://127.0.0.1:3000"];
```

- 首次请求会**并行探测** `/api/v1/health`，自动选择可达地址；GET 请求失败时会切换到其他候选地址。写操作不自动重试，避免重复下单或重复接单。
- 微信开发者工具模拟器可直接访问 `127.0.0.1`；真机需与电脑在同一局域网，并把 `config/env.ts` 中的地址改为电脑的局域网 IP。
- 如需临时指定地址，可在开发者工具 Console 执行：

```js
wx.setStorageSync("mimi_api_base_url", "http://<你的局域网IP>:3000")
```

该地址会作为首个候选，不可达时仍会回退到内置地址；清除用 `wx.removeStorageSync("mimi_api_base_url")`。

- 正式环境：必须改成已备案的 HTTPS 域名，并移除本地 IP 候选。

## 导航与角色

小程序为单一应用，内部按角色分层：

- **学生端**使用底部 tab（首页 / 订单 / 我的）。
- **商家端**与**配送端**均已下沉到分包：`merchant/`（工作台单页分「订单 / 菜单 / 库存」三段）与 `courier/`（工作台单页分「任务池 / 进行中 / 历史」三段）。
- 两端都从「我的」页按资质状态进入；分包页面自身会再次校验资质与活动角色，未通过审核时只显示状态说明。
- **登录页**支持两种模式：
  - `guide`（默认）：展示「点餐 / 开店 / 配送」三个入口。
  - `silent`：不展示角色选择，登录后回到来源页；用于结算等被动登录场景，参数形如
    `/pages/login/login?mode=silent&redirect=%2Fpages%2Fcart%2Findex`。
- 角色选择只决定登录后的去向，不授予权限；权限始终由服务端按活动角色与资质状态校验。

## 页面

```text
主包
pages/home/index           首页（tab）：区域、默认地址、附近商家
pages/orders/index         我的订单（tab）：进行中 / 已完成
pages/profile/index        我的（tab）：地址、商家服务、配送服务、退出
pages/login/login          登录：角色引导 / 静默登录
pages/store/index          店铺菜单和 SKU 库存
pages/cart/index           购物车和结算
pages/order/detail/index   订单详情、支付与取消
pages/address/list/index   地址列表
pages/address/edit/index   新增/编辑地址
pages/merchant-apply/index 商家入驻申请

商家分包 merchant/
merchant/workbench/index    商家工作台：订单 / 菜单 / 库存三段
merchant/order-detail/index 商家订单详情：接单/拒单/出餐/自配送
merchant/product-edit/index 商品与 SKU 编辑

配送分包 courier/
courier/workbench/index     配送工作台：任务池 / 进行中 / 历史三段
```

## 类型检查

```bash
pnpm typecheck:miniprogram
```
