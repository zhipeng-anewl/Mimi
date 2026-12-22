import { request } from "../utils/request";

export interface BootstrapResult {
  campus: { id: string; name: string } | null;
  zone: { id: string; name: string } | null;
  agreementVersions: {
    user?: string;
    privacy?: string;
    merchant?: string;
    courier?: string;
  };
  features: Record<string, boolean>;
  serverTime: string;
}

export function fetchBootstrap(): Promise<BootstrapResult> {
  return request<BootstrapResult>({ path: "/api/v1/bootstrap" });
}
