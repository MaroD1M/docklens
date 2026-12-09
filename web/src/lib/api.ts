import type { Endpoint } from "../types";

export interface EndpointMetaPatch {
  hidden?: boolean;
  favorite?: boolean;
  tags?: string[];
}

export async function patchEndpoint(id: string, patch: EndpointMetaPatch): Promise<boolean> {
  try {
    const response = await fetch(`/api/v1/endpoints/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(patch),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function requestRefresh(): Promise<boolean> {
  try {
    const response = await fetch("/api/v1/refresh", { method: "POST" });
    return response.ok;
  } catch {
    return false;
  }
}


export type ToolProtocol = "tcp" | "udp" | "sctp";

export interface PortCheckResponse {
  ip: string;
  port: number;
  protocol: ToolProtocol;
  available: boolean;
  matches: Endpoint[];
  alternatives: number[];
}

export interface FreePortResponse {
  from: number;
  to: number;
  protocol: ToolProtocol | "all";
  count: number;
  ports: number[];
}

async function requestTool<T>(path: string): Promise<T> {
  const response = await fetch(path, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as
      | { error?: { message?: string } }
      | null;
    throw new Error(data?.error?.message ?? `请求失败（HTTP ${response.status}）`);
  }
  return (await response.json()) as T;
}

export function checkPort(params: {
  ip: string;
  port: number;
  protocol: ToolProtocol;
}): Promise<PortCheckResponse> {
  const query = new URLSearchParams({
    port: String(params.port),
    proto: params.protocol,
  });
  if (params.ip) query.set("ip", params.ip);
  return requestTool<PortCheckResponse>(`/api/v1/tools/check-port?${query}`);
}

export function findFreePorts(params: {
  from: number;
  to: number;
  count: number;
  protocol: ToolProtocol;
}): Promise<FreePortResponse> {
  const query = new URLSearchParams({
    from: String(params.from),
    to: String(params.to),
    count: String(params.count),
    proto: params.protocol,
  });
  return requestTool<FreePortResponse>(`/api/v1/tools/free-port?${query}`);
}
