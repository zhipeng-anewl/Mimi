import { jsonOk, withApiErrorHandling } from "@/lib/http/response";

export const dynamic = "force-dynamic";

export const GET = withApiErrorHandling(async (_request, requestId) => {
  return jsonOk(
    {
      status: "ok",
      service: "mimi-api",
      time: new Date().toISOString(),
    },
    requestId,
  );
});
