import type { AccessIp, Endpoint, EndpointSource } from "../../types";
import { endpointUrl, isWildcardIp, primaryIp } from "../../lib/format";

export interface EndpointGroup {
  key: string;
  endpoints: Endpoint[];
  primary: Endpoint;
  protocols: Endpoint["protocol"][];
  sources: EndpointSource[];
  addressCount: number;
  containerPorts: number[];
  favorite: boolean;
  hidden: boolean;
  url: string;
  updatedAt: string;
}

const sourceRank: Record<EndpointSource, number> = {
  PUBLISHED: 0,
  HOST_LISTENER: 1,
  PROXY_LABEL: 2,
  MANUAL: 3,
  EXPOSED: 4,
  INFERRED: 5,
};

const protocolRank: Record<Endpoint["protocol"], number> = {
  tcp: 0,
  udp: 1,
  sctp: 2,
};

function groupKey(endpoint: Endpoint): string {
  const owner = endpoint.container && endpoint.container !== "—" ? endpoint.container : endpoint.service;
  const network = endpoint.networkId || endpoint.network;
  return [
    owner,
    endpoint.port,
    endpoint.containerPort ?? "",
    endpoint.scope,
    network,
  ].join("|");
}

export function collectGroupAddresses(endpoints: Endpoint[]): AccessIp[] {
  const seen = new Set<string>();
  const addresses: AccessIp[] = [];
  for (const endpoint of endpoints) {
    for (const item of endpoint.accessIps ?? []) {
      const key = `${item.ip}|${item.kind}|${item.iface ?? ""}`;
      if (!item.ip || seen.has(key)) continue;
      seen.add(key);
      addresses.push(item);
    }
    if (!isWildcardIp(endpoint.ip) && !addresses.some((item) => item.ip === endpoint.ip)) {
      addresses.push({ ip: endpoint.ip, kind: "other" });
    }
  }
  return addresses.sort((a, b) => {
    const family = (value: string) => (value.includes(":") ? 6 : 4);
    const byFamily = family(a.ip) - family(b.ip);
    if (byFamily !== 0) return byFamily;
    if (Boolean(a.preferred) !== Boolean(b.preferred)) return a.preferred ? -1 : 1;
    return 0;
  });
}

export function groupEndpoints(endpoints: Endpoint[]): EndpointGroup[] {
  const map = new Map<string, Endpoint[]>();
  for (const endpoint of endpoints) {
    const key = groupKey(endpoint);
    const list = map.get(key);
    if (list) list.push(endpoint);
    else map.set(key, [endpoint]);
  }

  return Array.from(map, ([key, items]) => {
    const sorted = [...items].sort((a, b) => {
      const source = sourceRank[a.source] - sourceRank[b.source];
      if (source !== 0) return source;
      const protocol = protocolRank[a.protocol] - protocolRank[b.protocol];
      if (protocol !== 0) return protocol;
      return a.id.localeCompare(b.id);
    });
    const primary = sorted[0];
    const protocols = Array.from(new Set(sorted.map((endpoint) => endpoint.protocol))).sort(
      (a, b) => protocolRank[a] - protocolRank[b],
    );
    const sources = Array.from(new Set(sorted.map((endpoint) => endpoint.source)));
    const containerPorts = Array.from(
      new Set(
        sorted
          .map((endpoint) => endpoint.containerPort)
          .filter((port): port is number => typeof port === "number"),
      ),
    );
    const addresses = collectGroupAddresses(sorted);
    const addressCount = new Set(
      [primaryIp(primary), ...addresses.map((item) => item.ip)].filter(Boolean),
    ).size;
    const url = sorted.map(endpointUrl).find(Boolean) ?? "";
    return {
      key,
      endpoints: sorted,
      primary,
      protocols,
      sources,
      addressCount,
      containerPorts,
      favorite: sorted.some((endpoint) => endpoint.favorite),
      hidden: sorted.every((endpoint) => endpoint.hidden),
      url,
      updatedAt: primary.updatedAt,
    };
  });
}
