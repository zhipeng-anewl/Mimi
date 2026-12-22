/**
 * 本地联调 API 地址。
 * 默认使用微信开发者工具模拟器可直接访问的本机地址；
 * 真机联调时请改为电脑的局域网 IP（手机与电脑需在同一网络），
 * 或在开发者工具 Console 中临时覆盖：
 * wx.setStorageSync("mimi_api_base_url", "http://<你的局域网IP>:3000")
 * 请求层会并行探测健康检查，自动选择可达的地址。
 * 正式环境必须改成已备案的 HTTPS 域名，并移除本地 IP。
 */
const LOCAL_API_BASE_URL = "http://127.0.0.1:3000";

export const API_BASE_URL = LOCAL_API_BASE_URL;

/** 开发环境候选地址；请求层并行探测，自动选择可达地址。 */
export const API_BASE_URL_CANDIDATES = [LOCAL_API_BASE_URL];

export const APP_NAME = "Mimi";
