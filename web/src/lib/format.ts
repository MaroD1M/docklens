import type {
  AccessIp,
  DataStatus,
  Endpoint,
  EndpointScope,
  EndpointSource,
  EndpointStatus,
} from "../types";

export const scopeLabels: Record<EndpointScope, string> = {
  HOST: "宿主机",
  CONTAINER: "容器内",
  LAN: "局域网",
  OVERLAY: "Overlay",
  LOOPBACK: "回环",
  HOST_NET: "host 网络",
  EXTERNAL: "外部",
};

export const sourceLabels: Record<EndpointSource, string> = {
  PUBLISHED: "发布映射",
  HOST_LISTENER: "宿主监听",
  EXPOSED: "内部声明",
  PROXY_LABEL: "反向代理",
  INFERRED: "推断",
  MANUAL: "手动",
};

export const statusLabels: Record<EndpointStatus, string> = {
  running: "运行中",
  stale: "最后已知",
  hidden: "已隐藏",
};

export const dataStatusLabels: Record<DataStatus, string> = {
  loading: "连接中",
  live: "实时",
  degraded: "运行异常",
  stale: "数据过期",
  offline: "离线演示",
};

export function endpointStatusLabel(endpoint: Endpoint): string {
  if (endpoint.hidden || endpoint.status === "hidden") return statusLabels.hidden;
  if (endpoint.source === "INFERRED") return "推断";
  return statusLabels[endpoint.status];
}

export const accessIpKindLabels: Record<AccessIp["kind"], string> = {
  lan: "局域网",
  vpn: "VPN",
  loopback: "回环",
  container: "容器",
  public: "公网",
  other: "其他",
};

export function isWildcardIp(value: string): boolean {
  return value === "0.0.0.0" || value === "::" || value === "";
}

function ipFamily(value: string): 4 | 6 {
  return value.includes(":") ? 6 : 4;
}

export function primaryIp(endpoint: Endpoint): string {
  const usable = (endpoint.accessIps ?? []).filter(
    (item) => item.ip && !isWildcardIp(item.ip),
  );
  const pick = (family: 4 | 6): string => {
    const matches = usable.filter((item) => ipFamily(item.ip) === family);
    return matches.find((item) => item.preferred)?.ip ?? matches[0]?.ip ?? "";
  };
  const accessIp = pick(4) || pick(6);
  if (accessIp) return accessIp;
  if (!isWildcardIp(endpoint.ip)) return endpoint.ip;
  return "";
}

export function endpointAddress(endpoint: Endpoint): string {
  const ip = primaryIp(endpoint);
  if (!ip) return "—";
  const host = ip.includes(":") ? `[${ip}]` : ip;
  return `${host}:${endpoint.port}`;
}

export function endpointUrl(endpoint: Endpoint): string {
  if (endpoint.url) return endpoint.url;
  if (endpoint.protocol !== "tcp") return "";
  if (
    endpoint.scope !== "HOST" &&
    endpoint.scope !== "LAN" &&
    endpoint.scope !== "HOST_NET" &&
    endpoint.scope !== "LOOPBACK"
  ) {
    return "";
  }
  const ip = primaryIp(endpoint);
  if (!ip) return "";
  const scheme = [443, 8443, 9443].includes(endpoint.port) ? "https" : "http";
  return `${scheme}://${endpointAddress(endpoint)}`;
}

export function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(value < 0.01 ? 2 : 1)}%`;
}

export function classNames(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}
