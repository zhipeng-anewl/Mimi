import { verifyJobSignature } from "@/lib/http/job-signature";
import { jsonOk, withApiErrorHandling } from "@/lib/http/response";
import { createOrderServiceDependencies } from "@/lib/modules/orders/dependencies";
import {
  expireAcceptances,
  expirePendingPayments,
} from "@/lib/modules/orders/service";
import { createPaymentsServiceDependencies } from "@/lib/modules/payments/dependencies";
import { refundOrder } from "@/lib/modules/payments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = withApiErrorHandling(async (request, requestId) => {
  const rawBody = await request.text();
  verifyJobSignature(request, rawBody);

  const orderDeps = createOrderServiceDependencies();
  const paymentDeps = createPaymentsServiceDependencies();
  const expiredPayments = await expirePendingPayments(orderDeps);
  const expiredAcceptances = await expireAcceptances(orderDeps);
  let refunded = 0;

  for (const intent of expiredAcceptances) {
    const refund = await refundOrder(
      intent.orderId,
      {
        reasonCode: "accept_timeout",
        reasonText: "商家超时未接单，自动取消并退款",
        actorType: "system",
        actorId: null,
      },
      paymentDeps,
    );

    if (refund !== null) {
      refunded += 1;
    }
  }

  return jsonOk(
    {
      expiredPayments: expiredPayments.length,
      expiredAcceptances: expiredAcceptances.length,
      refundsIssued: refunded,
    },
    requestId,
  );
});
