import { DomainError } from "@/lib/shared/errors";

import type {
  PaymentAdapter,
  PrepayRequest,
  PrepayResult,
  ProviderPaymentResult,
  ProviderRefundResult,
  RefundRequest,
  RefundResult,
} from "./types";

interface SimulatedPayment {
  readonly amountCents: number;
  readonly currency: string;
  readonly spMchId: string;
  readonly subMchId: string;
  readonly appId: string;
  readonly paidAt: Date;
  readonly providerTransactionId: string;
}

export interface SimulationControl {
  markPaid(input: {
    outTradeNo: string;
    amountCents: number;
    currency: string;
    spMchId: string;
    subMchId: string;
    appId: string;
    providerTransactionId: string;
    paidAt: Date;
  }): void;
}

const simulationState = new Map<string, SimulatedPayment>();

/**
 * 开发/测试专用适配器：不接触真实资金。
 * 只在 NODE_ENV 非 production 且未显式关闭模拟时启用；
 * 生产环境必须使用微信服务商适配器。
 */
export function createSimulationAdapter(): PaymentAdapter & SimulationControl {
  return {
    mode: "simulation",

    markPaid(input) {
      simulationState.set(input.outTradeNo, {
        amountCents: input.amountCents,
        currency: input.currency,
        spMchId: input.spMchId,
        subMchId: input.subMchId,
        appId: input.appId,
        paidAt: input.paidAt,
        providerTransactionId: input.providerTransactionId,
      });
    },

    async createPrepay(request: PrepayRequest): Promise<PrepayResult> {
      return {
        mode: "simulation",
        prepayId: `sim_${request.outTradeNo}`,
        payParams: null,
      };
    },

    async queryPayment(outTradeNo, spMchId, subMchId) {
      const entry = simulationState.get(outTradeNo);

      if (entry === undefined) {
        return {
          outTradeNo,
          providerTransactionId: "",
          tradeState: "NOTPAY",
          amountCents: 0,
          currency: "CNY",
          spMchId,
          subMchId,
          appId: "",
          successTime: null,
        };
      }

      return {
        outTradeNo,
        providerTransactionId: entry.providerTransactionId,
        tradeState: "SUCCESS",
        amountCents: entry.amountCents,
        currency: entry.currency,
        spMchId: entry.spMchId,
        subMchId: entry.subMchId,
        appId: entry.appId,
        successTime: entry.paidAt,
      };
    },

    async refund(request: RefundRequest): Promise<RefundResult> {
      return {
        providerRefundId: `sim_refund_${request.outRefundNo}`,
        status: "succeeded",
      };
    },

    async parsePaymentCallback(): Promise<ProviderPaymentResult> {
      throw new DomainError(
        "SIMULATION_MODE",
        "模拟支付模式不接收真实微信回调",
        503,
      );
    },

    async parseRefundCallback(): Promise<ProviderRefundResult> {
      throw new DomainError(
        "SIMULATION_MODE",
        "模拟支付模式不接收真实微信回调",
        503,
      );
    },
  };
}
