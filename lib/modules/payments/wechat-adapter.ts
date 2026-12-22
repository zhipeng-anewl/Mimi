import {
  createDecipheriv,
  createSign,
  createVerify,
  randomBytes,
} from "node:crypto";

import { getServerEnv } from "@/lib/env";
import { ConfigurationError, DomainError } from "@/lib/shared/errors";

import type {
  PaymentAdapter,
  PrepayRequest,
  PrepayResult,
  ProviderPaymentResult,
  ProviderRefundResult,
  RefundRequest,
  RefundResult,
} from "./types";

const API_BASE = "https://api.mch.weixin.qq.com";
const CALLBACK_MAX_SKEW_SECONDS = 300;

export interface WechatPayConfig {
  readonly spMchId: string;
  readonly certSerialNo: string;
  readonly privateKeyPem: string;
  readonly apiV3Key: string;
  readonly platformPublicKeyPem: string;
  readonly appId: string;
  readonly notifyUrl: string;
  readonly refundNotifyUrl: string;
}

function normalizePem(value: string): string {
  return value.replace(/\\n/g, "\n").trim();
}

export function loadWechatPayConfig(): WechatPayConfig {
  const env = getServerEnv();
  const missing = (
    [
      "WECHAT_PAY_SP_MCH_ID",
      "WECHAT_PAY_SP_CERT_SERIAL_NO",
      "WECHAT_PAY_SP_PRIVATE_KEY",
      "WECHAT_PAY_API_V3_KEY",
      "WECHAT_PAY_PLATFORM_PUBLIC_KEY",
      "WECHAT_APP_ID",
      "WECHAT_PAY_NOTIFY_URL",
      "WECHAT_PAY_REFUND_NOTIFY_URL",
    ] as const
  ).filter((key) => {
    const value = env[key];
    return typeof value !== "string" || value.length === 0;
  });

  if (missing.length > 0) {
    throw new ConfigurationError(
      `微信支付服务商配置缺失：${missing.join(", ")}`,
    );
  }

  return {
    spMchId: env.WECHAT_PAY_SP_MCH_ID as string,
    certSerialNo: env.WECHAT_PAY_SP_CERT_SERIAL_NO as string,
    privateKeyPem: normalizePem(env.WECHAT_PAY_SP_PRIVATE_KEY as string),
    apiV3Key: env.WECHAT_PAY_API_V3_KEY as string,
    platformPublicKeyPem: normalizePem(
      env.WECHAT_PAY_PLATFORM_PUBLIC_KEY as string,
    ),
    appId: env.WECHAT_APP_ID as string,
    notifyUrl: env.WECHAT_PAY_NOTIFY_URL as string,
    refundNotifyUrl: env.WECHAT_PAY_REFUND_NOTIFY_URL as string,
  };
}

export function signRsaSha256(message: string, privateKeyPem: string): string {
  const signer = createSign("RSA-SHA256");
  signer.update(message, "utf8");
  return signer.sign(privateKeyPem, "base64");
}

export function verifyRsaSha256(
  message: string,
  signatureBase64: string,
  publicKeyPem: string,
): boolean {
  const verifier = createVerify("RSA-SHA256");
  verifier.update(message, "utf8");

  try {
    return verifier.verify(publicKeyPem, signatureBase64, "base64");
  } catch {
    return false;
  }
}

export function buildAuthorizationHeader(input: {
  method: string;
  urlPathWithQuery: string;
  body: string;
  mchId: string;
  certSerialNo: string;
  privateKeyPem: string;
  timestamp?: number;
  nonce?: string;
}): string {
  const timestamp = input.timestamp ?? Math.floor(Date.now() / 1000);
  const nonce = input.nonce ?? randomBytes(16).toString("hex");
  const message = `${input.method}\n${input.urlPathWithQuery}\n${timestamp}\n${nonce}\n${input.body}\n`;
  const signature = signRsaSha256(message, input.privateKeyPem);

  return (
    `WECHATPAY2-SHA256-RSA2048 mchid="${input.mchId}",` +
    `nonce_str="${nonce}",signature="${signature}",` +
    `timestamp="${timestamp}",serial_no="${input.certSerialNo}"`
  );
}

export function verifyCallbackSignature(input: {
  headers: Readonly<Record<string, string>>;
  rawBody: string;
  platformPublicKeyPem: string;
  nowSeconds?: number;
}): boolean {
  const timestamp = input.headers["wechatpay-timestamp"];
  const nonce = input.headers["wechatpay-nonce"];
  const signature = input.headers["wechatpay-signature"];

  if (
    timestamp === undefined ||
    nonce === undefined ||
    signature === undefined
  ) {
    return false;
  }

  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const parsed = Number(timestamp);

  if (!Number.isFinite(parsed) || Math.abs(now - parsed) > CALLBACK_MAX_SKEW_SECONDS) {
    return false;
  }

  return verifyRsaSha256(
    `${timestamp}\n${nonce}\n${input.rawBody}\n`,
    signature,
    input.platformPublicKeyPem,
  );
}

export function decryptResource(
  apiV3Key: string,
  resource: { nonce: string; associated_data?: string; ciphertext: string },
): string {
  const payload = Buffer.from(resource.ciphertext, "base64");
  const authTag = payload.subarray(payload.length - 16);
  const encrypted = payload.subarray(0, payload.length - 16);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(apiV3Key, "utf8"),
    Buffer.from(resource.nonce, "utf8"),
  );

  if (resource.associated_data !== undefined) {
    decipher.setAAD(Buffer.from(resource.associated_data, "utf8"));
  }

  decipher.setAuthTag(authTag);

  return Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]).toString("utf8");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readInt(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}

async function callWechatApi(
  config: WechatPayConfig,
  method: "GET" | "POST",
  pathWithQuery: string,
  body: unknown,
): Promise<unknown> {
  const bodyText = body === null ? "" : JSON.stringify(body);
  const authorization = buildAuthorizationHeader({
    method,
    urlPathWithQuery: pathWithQuery,
    body: bodyText,
    mchId: config.spMchId,
    certSerialNo: config.certSerialNo,
    privateKeyPem: config.privateKeyPem,
  });

  let response: Response;

  try {
    response = await fetch(`${API_BASE}${pathWithQuery}`, {
      method,
      headers: {
        authorization,
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "mimi-payments/1.0",
      },
      body: method === "POST" ? bodyText : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new DomainError(
      "UPSTREAM_UNAVAILABLE",
      "微信支付服务暂时不可用",
      503,
    );
  }

  const text = await response.text();

  if (!response.ok) {
    throw new DomainError(
      "WECHAT_PAY_REQUEST_FAILED",
      `微信支付接口返回 ${response.status}`,
      502,
    );
  }

  if (text.length === 0) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new DomainError("WECHAT_PAY_BAD_RESPONSE", "微信支付响应解析失败", 502);
  }
}

function toProviderResult(value: unknown): ProviderPaymentResult | null {
  if (!isRecord(value)) {
    return null;
  }

  const outTradeNo = readString(value.out_trade_no);
  const transactionId = readString(value.transaction_id);
  const tradeState = readString(value.trade_state);
  const amount = isRecord(value.amount) ? value.amount : null;
  const total = amount === null ? null : readInt(amount.total);
  const currency = amount === null ? null : readString(amount.currency);
  const spMchId = readString(value.sp_mchid);
  const subMchId = readString(value.sub_mchid);
  const appId = readString(value.sp_appid);

  if (
    outTradeNo === null ||
    tradeState === null ||
    total === null ||
    spMchId === null ||
    subMchId === null ||
    appId === null
  ) {
    return null;
  }

  const successTimeRaw = readString(value.success_time);
  const successTime =
    successTimeRaw === null ? null : new Date(successTimeRaw);

  return {
    outTradeNo,
    providerTransactionId: transactionId ?? "",
    tradeState: tradeState as ProviderPaymentResult["tradeState"],
    amountCents: total,
    currency: currency ?? "CNY",
    spMchId,
    subMchId,
    appId,
    successTime:
      successTime !== null && Number.isFinite(successTime.getTime())
        ? successTime
        : null,
  };
}

export function createWechatPayAdapter(
  config: WechatPayConfig = loadWechatPayConfig(),
): PaymentAdapter {
  return {
    mode: "wechat",

    async createPrepay(request: PrepayRequest): Promise<PrepayResult> {
      const payload = await callWechatApi(
        config,
        "POST",
        "/v3/pay/partner/transactions/jsapi",
        {
          sp_appid: request.appId,
          sp_mchid: request.spMchId,
          sub_mchid: request.subMchId,
          description: request.description,
          out_trade_no: request.outTradeNo,
          notify_url: request.notifyUrl,
          time_expire: request.expiresAt
            .toISOString()
            .replace("Z", "+00:00"),
          amount: {
            total: request.amountCents,
            currency: request.currency,
          },
          payer: { sp_openid: request.payerOpenid },
        },
      );

      const prepayId = isRecord(payload) ? readString(payload.prepay_id) : null;

      if (prepayId === null) {
        throw new DomainError(
          "WECHAT_PAY_PREPAY_FAILED",
          "微信预支付单创建失败",
          502,
        );
      }

      const timeStamp = String(Math.floor(Date.now() / 1000));
      const nonceStr = randomBytes(16).toString("hex");
      const packageValue = `prepay_id=${prepayId}`;
      const paySign = signRsaSha256(
        `${request.appId}\n${timeStamp}\n${nonceStr}\n${packageValue}\n`,
        config.privateKeyPem,
      );

      return {
        mode: "wechat",
        prepayId,
        payParams: {
          timeStamp,
          nonceStr,
          package: packageValue,
          signType: "RSA",
          paySign,
        },
      };
    },

    async queryPayment(outTradeNo, spMchId, subMchId) {
      const path =
        `/v3/pay/partner/transactions/out-trade-no/${encodeURIComponent(outTradeNo)}` +
        `?sp_mchid=${encodeURIComponent(spMchId)}&sub_mchid=${encodeURIComponent(subMchId)}`;
      const payload = await callWechatApi(config, "GET", path, null);

      return toProviderResult(payload);
    },

    async refund(request: RefundRequest): Promise<RefundResult> {
      const payload = await callWechatApi(
        config,
        "POST",
        "/v3/refund/domestic/refunds",
        {
          sub_mchid: request.subMchId,
          out_trade_no: request.outTradeNo,
          out_refund_no: request.outRefundNo,
          reason: request.reason,
          notify_url: request.notifyUrl,
          amount: {
            refund: request.refundCents,
            total: request.totalCents,
            currency: request.currency,
          },
        },
      );

      if (!isRecord(payload)) {
        throw new DomainError("WECHAT_PAY_REFUND_FAILED", "微信退款响应异常", 502);
      }

      const status = readString(payload.status);
      const refundId = readString(payload.refund_id);

      if (status === "SUCCESS") {
        return { providerRefundId: refundId, status: "succeeded" };
      }

      if (status === "PROCESSING") {
        return { providerRefundId: refundId, status: "processing" };
      }

      return {
        providerRefundId: refundId,
        status: "failed",
        failureCode: status ?? "UNKNOWN",
        failureReason: readString(payload.message) ?? undefined,
      };
    },

    async parsePaymentCallback(headers, rawBody) {
      if (
        !verifyCallbackSignature({
          headers,
          rawBody,
          platformPublicKeyPem: config.platformPublicKeyPem,
        })
      ) {
        throw new DomainError("CALLBACK_SIGNATURE_INVALID", "支付回调验签失败", 401);
      }

      const parsed: unknown = JSON.parse(rawBody);

      if (!isRecord(parsed) || !isRecord(parsed.resource)) {
        throw new DomainError("CALLBACK_BAD_BODY", "支付回调报文格式错误", 400);
      }

      const resource = parsed.resource;
      const nonce = readString(resource.nonce);
      const ciphertext = readString(resource.ciphertext);

      if (nonce === null || ciphertext === null) {
        throw new DomainError("CALLBACK_BAD_BODY", "支付回调资源缺失", 400);
      }

      const decrypted = decryptResource(config.apiV3Key, {
        nonce,
        ciphertext,
        associated_data: readString(resource.associated_data) ?? undefined,
      });
      const result = toProviderResult(JSON.parse(decrypted) as unknown);

      if (result === null) {
        throw new DomainError("CALLBACK_BAD_BODY", "支付回调内容不完整", 400);
      }

      return result;
    },

    async parseRefundCallback(headers, rawBody) {
      if (
        !verifyCallbackSignature({
          headers,
          rawBody,
          platformPublicKeyPem: config.platformPublicKeyPem,
        })
      ) {
        throw new DomainError("CALLBACK_SIGNATURE_INVALID", "退款回调验签失败", 401);
      }

      const parsed: unknown = JSON.parse(rawBody);

      if (!isRecord(parsed) || !isRecord(parsed.resource)) {
        throw new DomainError("CALLBACK_BAD_BODY", "退款回调报文格式错误", 400);
      }

      const resource = parsed.resource;
      const nonce = readString(resource.nonce);
      const ciphertext = readString(resource.ciphertext);

      if (nonce === null || ciphertext === null) {
        throw new DomainError("CALLBACK_BAD_BODY", "退款回调资源缺失", 400);
      }

      const decrypted: unknown = JSON.parse(
        decryptResource(config.apiV3Key, {
          nonce,
          ciphertext,
          associated_data: readString(resource.associated_data) ?? undefined,
        }),
      );

      if (!isRecord(decrypted)) {
        throw new DomainError("CALLBACK_BAD_BODY", "退款回调内容错误", 400);
      }

      const outRefundNo = readString(decrypted.out_refund_no);
      const refundStatus = readString(decrypted.refund_status);
      const amount = isRecord(decrypted.amount) ? decrypted.amount : null;
      const refundCents = amount === null ? null : readInt(amount.refund);

      if (outRefundNo === null || refundStatus === null || refundCents === null) {
        throw new DomainError("CALLBACK_BAD_BODY", "退款回调内容不完整", 400);
      }

      return {
        outRefundNo,
        providerRefundId: readString(decrypted.refund_id),
        status:
          refundStatus === "SUCCESS"
            ? "succeeded"
            : refundStatus === "PROCESSING"
              ? "processing"
              : "failed",
        amountCents: refundCents,
      };
    },
  };
}
