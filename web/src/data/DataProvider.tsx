import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  ContainerInfo,
  DataStatus,
  Endpoint,
  HostInfo,
  NetworkInfo,
  Overview,
  OverviewStats,
  PortCell,
  RecentEvent,
  Snapshot,
  Warning,
} from "../types";
import {
  buildPortCells,
  buildUdpPorts,
  containers as demoContainers,
  endpoints as demoEndpoints,
  networks as demoNetworks,
  overviewStats as demoStats,
  recentEvents as demoRecentEvents,
} from "./mock";
import { patchEndpoint, requestRefresh } from "../lib/api";

export interface HostState {
  name: string;
  ip: string;
  dockerVersion: string;
  source: "live" | "mock";
}

interface DataContextValue {
  status: DataStatus;
  snapshot: Snapshot;
  overview: Overview;
  portCells: PortCell[];
  udpPorts: PortCell[];
  error: string | null;
  lastUpdated: number | null;
  scanning: boolean;
  refresh: () => Promise<void>;
  updateEndpointMeta: (
    id: string,
    patch: { hidden?: boolean; favorite?: boolean; tags?: string[] },
  ) => Promise<boolean>;
}

const emptyCounts: OverviewStats = {
  containers: 0,
  endpoints: 0,
  networks: 0,
  conflicts: 0,
  newToday: 0,
  ipChanges: 0,
};

const demoHost: HostInfo = { id: "local", name: "本地 Docker" };

const initialSnapshot: Snapshot = {
  scannedAt: new Date().toISOString(),
  host: demoHost,
  containers: demoContainers,
  networks: demoNetworks,
  endpoints: demoEndpoints,
};

const initialOverview: Overview = {
  host: demoHost,
  counts: demoStats,
  warnings: [],
  recent: demoRecentEvents,
  favorites: demoEndpoints.filter((endpoint) => endpoint.favorite && !endpoint.hidden),
};

function normalizeEndpoint(endpoint: Endpoint): Endpoint {
  return {
    ...endpoint,
    tags: Array.isArray(endpoint.tags) ? endpoint.tags : [],
    accessIps: Array.isArray(endpoint.accessIps) ? endpoint.accessIps : [],
  };
}

function normalizeSnapshot(raw: Partial<Snapshot>): Snapshot | null {
  if (raw.endpoints !== null && !Array.isArray(raw.endpoints)) return null;
  return {
    scannedAt: typeof raw.scannedAt === "string" ? raw.scannedAt : new Date().toISOString(),
    host: raw.host ?? demoHost,
    containers: Array.isArray(raw.containers)
      ? raw.containers.map((container) => ({
          ...container,
          networks: Array.isArray(container.networks) ? container.networks : [],
        }))
      : [],
    networks: Array.isArray(raw.networks)
      ? raw.networks.map((network) => ({
          ...network,
          usedIps: Array.isArray(network.usedIps) ? network.usedIps : [],
        }))
      : [],
    endpoints: Array.isArray(raw.endpoints) ? raw.endpoints.map(normalizeEndpoint) : [],
    ipPools: raw.ipPools,
    warnings: Array.isArray(raw.warnings) ? raw.warnings : [],
    recent: Array.isArray(raw.recent) ? raw.recent : [],
  };
}

function normalizeOverview(raw: Partial<Overview>, snapshot: Snapshot): Overview {
  return {
    host: raw.host ?? snapshot.host,
    counts: { ...emptyCounts, ...(raw.counts ?? {}) },
    warnings: Array.isArray(raw.warnings) ? raw.warnings : snapshot.warnings ?? [],
    recent: Array.isArray(raw.recent)
      ? (raw.recent as RecentEvent[])
      : snapshot.recent ?? [],
    favorites: snapshot.endpoints.filter((endpoint) => endpoint.favorite && !endpoint.hidden),
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function isDockerUnavailable(warning: Warning): boolean {
  if (warning.severity !== "danger") return false;
  if (warning.type === "DOCKER_UNAVAILABLE") return true;
  const text = `${warning.type} ${warning.title ?? ""} ${warning.message ?? ""} ${warning.detail ?? ""}`.toLowerCase();
  return /docker/.test(text) && /(unavailable|not available|unreachable|not running|无法|不可用|未运行|连接失败)/.test(text);
}

const DataContext = createContext<DataContextValue | null>(null);
const HostContext = createContext<HostState>({
  name: "本地 Docker",
  ip: "",
  dockerVersion: "",
  source: "mock",
});

export function useHostInfo(): HostState {
  return useContext(HostContext);
}

function useDataContext(): DataContextValue {
  const value = useContext(DataContext);
  if (!value) throw new Error("DataProvider is missing");
  return value;
}

export function useData(): DataContextValue {
  return useDataContext();
}

export function useSnapshot(): Snapshot {
  return useDataContext().snapshot;
}

export function useEndpoints(): Endpoint[] {
  return useDataContext().snapshot.endpoints;
}

export function useNetworks(): NetworkInfo[] {
  return useDataContext().snapshot.networks;
}

export function useContainers(): ContainerInfo[] {
  return useDataContext().snapshot.containers;
}

export function useOverview(): Overview {
  return useDataContext().overview;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot>(initialSnapshot);
  const snapshotRef = useRef<Snapshot>(initialSnapshot);
  const etagRef = useRef("");
  const [overview, setOverview] = useState<Overview>(initialOverview);
  const [status, setStatus] = useState<DataStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [scanning, setScanning] = useState(true);
  const loadedOnce = useRef(false);
  const inFlight = useRef(false);
  const pendingReload = useRef(false);
  const refreshInFlight = useRef(false);
  const pendingMeta = useRef(
    new Map<
      string,
      {
        patch: { hidden?: boolean; favorite?: boolean; tags?: string[] };
        successAt?: number;
      }
    >(),
  );

  const load = useCallback(async () => {
    if (inFlight.current) {
      pendingReload.current = true;
      return;
    }
    inFlight.current = true;
    try {
      let attempts = 0;
      do {
        pendingReload.current = false;
        try {
          const startedAt = performance.now();
          const snapshotHeaders: HeadersInit = { Accept: "application/json" };
          if (etagRef.current) snapshotHeaders["If-None-Match"] = etagRef.current;
          const [snapshotResponse, overviewResponse] = await Promise.all([
            fetch("/api/v1/snapshot", { headers: snapshotHeaders }),
            fetch("/api/v1/overview", { headers: { Accept: "application/json" } }),
          ]);
          if (snapshotResponse.status !== 304 && !snapshotResponse.ok) {
            throw new Error(`快照请求失败（HTTP ${snapshotResponse.status}）`);
          }
          if (!overviewResponse.ok) {
            throw new Error(`概览请求失败（HTTP ${overviewResponse.status}）`);
          }
          const nextEtag = snapshotResponse.headers.get("ETag");
          if (nextEtag) etagRef.current = nextEtag;
          const rawOverview = (await overviewResponse.json()) as Partial<Overview>;
          if (snapshotResponse.status === 304) {
            const nextOverview = normalizeOverview(rawOverview, snapshotRef.current);
            const dangerWarning = nextOverview.warnings.find(isDockerUnavailable);
            setOverview(nextOverview);
            setStatus(dangerWarning ? "degraded" : "live");
            setError(
              dangerWarning
                ? dangerWarning.detail || dangerWarning.message || dangerWarning.title || "Docker 不可用"
                : null,
            );
            setLastUpdated(Date.now());
            loadedOnce.current = true;
          } else {
            const rawSnapshot = (await snapshotResponse.json()) as Partial<Snapshot>;
            const nextSnapshot = normalizeSnapshot(rawSnapshot);
            if (!nextSnapshot) {
              throw new Error("快照格式不正确");
            }
            for (const [id, entry] of pendingMeta.current) {
              if (entry.successAt && entry.successAt < startedAt) pendingMeta.current.delete(id);
            }
            const patchedSnapshot: Snapshot = {
              ...nextSnapshot,
              endpoints: nextSnapshot.endpoints.map((endpoint) => {
                const pending = pendingMeta.current.get(endpoint.id);
                return pending ? { ...endpoint, ...pending.patch } : endpoint;
              }),
            };
            const nextOverview = normalizeOverview(rawOverview, patchedSnapshot);
            const dangerWarning = nextOverview.warnings.find(isDockerUnavailable);
            snapshotRef.current = patchedSnapshot;
            setSnapshot(patchedSnapshot);
            setOverview(nextOverview);
            setStatus(dangerWarning ? "degraded" : "live");
            setError(
              dangerWarning
                ? dangerWarning.detail || dangerWarning.message || dangerWarning.title || "Docker 不可用"
                : null,
            );
            setLastUpdated(Date.now());
            loadedOnce.current = true;
          }
        } catch (loadError) {
          setStatus(loadedOnce.current ? "stale" : "offline");
          setError(errorMessage(loadError));
        }
        attempts += 1;
      } while (pendingReload.current && attempts < 3);
    } finally {
      inFlight.current = false;
      setScanning(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    setScanning(true);
    try {
      await requestRefresh();
      const startedAt = Date.now();
      while (Date.now() - startedAt < 20000) {
        await new Promise((resolve) => window.setTimeout(resolve, 600));
        try {
          const response = await fetch("/api/v1/status", {
            headers: { Accept: "application/json" },
          });
          if (response.ok) {
            const value = (await response.json()) as { scanning?: boolean };
            if (!value.scanning) break;
          }
        } catch {
          break;
        }
      }
      await load();
      while (inFlight.current) {
        await new Promise((resolve) => window.setTimeout(resolve, 50));
      }
    } finally {
      refreshInFlight.current = false;
      setScanning(false);
    }
  }, [load]);

  const updateEndpointMeta = useCallback(
    async (
      id: string,
      patch: { hidden?: boolean; favorite?: boolean; tags?: string[] },
    ): Promise<boolean> => {
      const currentEndpoint = snapshot.endpoints.find((endpoint) => endpoint.id === id);
      const nextEndpoint = currentEndpoint ? { ...currentEndpoint, ...patch } : null;
      setSnapshot((current) => {
        const next = {
          ...current,
          endpoints: current.endpoints.map((endpoint) =>
            endpoint.id === id ? { ...endpoint, ...patch } : endpoint,
          ),
        };
        snapshotRef.current = next;
        return next;
      });
      setOverview((current) => {
        const exists = current.favorites.some((endpoint) => endpoint.id === id);
        let favorites = current.favorites;
        if (exists) {
          favorites = current.favorites
            .map((endpoint) => (endpoint.id === id ? { ...endpoint, ...patch } : endpoint))
            .filter((endpoint) => endpoint.favorite && !endpoint.hidden);
        } else if (nextEndpoint?.favorite && !nextEndpoint.hidden) {
          favorites = [...current.favorites, nextEndpoint];
        }
        return { ...current, favorites };
      });
      pendingMeta.current.set(id, { patch });
      const saved = await patchEndpoint(id, patch);
      if (saved) {
        const pending = pendingMeta.current.get(id);
        if (pending) pending.successAt = performance.now();
      } else {
        pendingMeta.current.delete(id);
        etagRef.current = "";
        void load();
      }
      return saved;
    },
    [load, snapshot.endpoints],
  );

  useEffect(() => {
    let events: EventSource | null = null;
    const pollTimer = window.setInterval(() => void load(), 30000);

    void load();

    try {
      events = new EventSource("/api/v1/events");
      const reload = () => void load();
      events.addEventListener("snapshot", reload);
      events.addEventListener("endpoint.updated", reload);
      events.addEventListener("scan.status", (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent<string>).data) as {
            scanning?: boolean;
          };
          if (typeof payload.scanning === "boolean") setScanning(payload.scanning);
        } catch {
          void 0;
        }
      });
    } catch {
      events = null;
    }

    return () => {
      window.clearInterval(pollTimer);
      events?.close();
    };
  }, [load]);

  const host = useMemo<HostState>(
    () => ({
      name: snapshot.host?.name || "本地 Docker",
      ip: snapshot.host?.preferredIp || "",
      dockerVersion: snapshot.host?.dockerVersion || "",
      source:
        status === "live" || status === "degraded" || status === "stale" ? "live" : "mock",
    }),
    [snapshot.host, status],
  );

  const portCells = useMemo(() => buildPortCells(snapshot.endpoints), [snapshot.endpoints]);
  const udpPorts = useMemo(() => buildUdpPorts(snapshot.endpoints), [snapshot.endpoints]);

  const value = useMemo<DataContextValue>(
    () => ({
      status,
      snapshot,
      overview,
      portCells,
      udpPorts,
      error,
      lastUpdated,
      scanning,
      refresh,
      updateEndpointMeta,
    }),
    [status, snapshot, overview, portCells, udpPorts, error, lastUpdated, scanning, refresh, updateEndpointMeta],
  );

  return (
    <HostContext.Provider value={host}>
      <DataContext.Provider value={value}>{children}</DataContext.Provider>
    </HostContext.Provider>
  );
}
