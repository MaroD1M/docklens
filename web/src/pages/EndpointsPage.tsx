import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CheckCheck,
  CircleHelp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  LayoutGrid,
  List,
  PanelRight,
  RotateCcw,
  Search,
  Star,
  X,
} from "lucide-react";
import type { Endpoint, EndpointScope, EndpointSource } from "../types";
import { useData, useEndpoints, useNetworks } from "../data/DataProvider";
import { exportEndpoints, exportFormatLabels, type ExportFormat } from "../lib/export";
import {
  classNames,
  copyText,
  endpointAddress,
  endpointUrl,
  primaryIp,
  scopeLabels,
  sourceLabels,
  statusLabels,
} from "../lib/format";
import { Badge } from "../components/ui/Badge";
import { CopyButton } from "../components/ui/CopyButton";
import { EmptyState } from "../components/ui/EmptyState";
import { StatusDot } from "../components/ui/StatusDot";
import { useToast } from "../components/ui/Toast";
import { EndpointDrawer } from "../components/endpoint/EndpointDrawer";
import { matchesEndpointQuery, queryRequestsHidden } from "../components/endpoint/search";
import { groupEndpoints, type EndpointGroup } from "../components/endpoint/grouping";
import "../components/endpoint/endpoint.css";

type ScopeFilter = EndpointScope | "ALL";
type SourceFilter = EndpointSource | "ALL";
type ProtocolFilter = "ALL" | Endpoint["protocol"];
type ViewMode = "table" | "cards";
type CopyMode = "ip" | "address" | "url";
type SortKey = "service" | "port" | "ip" | "updated";
type SortDir = "asc" | "desc";

const pageSize = 50;

const sortOptions: Array<{ value: `${SortKey}:${SortDir}`; label: string }> = [
  { value: "service:asc", label: "服务 A → Z" },
  { value: "service:desc", label: "服务 Z → A" },
  { value: "port:asc", label: "端口升序" },
  { value: "port:desc", label: "端口降序" },
  { value: "ip:asc", label: "IP 升序" },
  { value: "updated:desc", label: "最近更新" },
];

function compareEndpoints(a: Endpoint, b: Endpoint, key: SortKey): number {
  if (key === "port") return a.port - b.port;
  if (key === "ip") return primaryIp(a).localeCompare(primaryIp(b), "zh-CN", { numeric: true });
  if (key === "updated") return a.updatedAt.localeCompare(b.updatedAt);
  const service = a.service.localeCompare(b.service, "zh-CN", { numeric: true });
  return service !== 0 ? service : a.port - b.port;
}

function compareGroups(a: EndpointGroup, b: EndpointGroup, key: SortKey): number {
  if (key === "updated") return a.updatedAt.localeCompare(b.updatedAt);
  return compareEndpoints(a.primary, b.primary, key);
}

type BadgeTone = "cyan" | "blue" | "green" | "amber" | "red" | "muted" | "violet";

const protocolOptions: Array<{ value: ProtocolFilter; label: string }> = [
  { value: "ALL", label: "全部" },
  { value: "tcp", label: "TCP" },
  { value: "udp", label: "UDP" },
  { value: "sctp", label: "SCTP" },
];

const sourceTone: Record<EndpointSource, BadgeTone> = {
  PUBLISHED: "green",
  HOST_LISTENER: "cyan",
  EXPOSED: "muted",
  PROXY_LABEL: "violet",
  INFERRED: "amber",
  MANUAL: "blue",
};

const protocolTone: Record<Endpoint["protocol"], BadgeTone> = {
  tcp: "cyan",
  udp: "amber",
  sctp: "violet",
};

function displayStatus(
  endpoint: Endpoint,
  hidden: boolean,
): { label: string; dot: "running" | "stale" | "hidden" | "inferred" } {
  if (hidden) return { label: statusLabels.hidden, dot: "hidden" };
  if (endpoint.source === "INFERRED") return { label: "推断", dot: "inferred" };
  return { label: statusLabels[endpoint.status], dot: endpoint.status };
}

export function EndpointsPage() {
  const endpoints = useEndpoints();
  const networks = useNetworks();
  const { updateEndpointMeta, status, refresh } = useData();
  const [searchParams, setSearchParams] = useSearchParams();
  const parsePage = (value: string | null): number => {
    const parsed = Number(value ?? "1");
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  };
  const [keyword, setKeywordRaw] = useState(() => searchParams.get("q") ?? "");
  const [scope, setScopeRaw] = useState<ScopeFilter>(() => {
    const value = searchParams.get("scope") ?? "";
    return value && value in scopeLabels ? (value as EndpointScope) : "ALL";
  });
  const [source, setSourceRaw] = useState<SourceFilter>(() => {
    const value = searchParams.get("source") ?? "";
    return value && value in sourceLabels ? (value as EndpointSource) : "ALL";
  });
  const [protocol, setProtocolRaw] = useState<ProtocolFilter>(() => {
    const value = searchParams.get("proto") ?? "";
    return value === "tcp" || value === "udp" || value === "sctp" ? value : "ALL";
  });
  const [showHidden, setShowHiddenRaw] = useState(() => searchParams.get("hidden") === "1");
  const [sort, setSortRaw] = useState<`${SortKey}:${SortDir}`>(() => {
    const value = searchParams.get("sort") ?? "";
    return sortOptions.some((option) => option.value === value)
      ? (value as `${SortKey}:${SortDir}`)
      : "service:asc";
  });
  const [page, setPage] = useState(() => parsePage(searchParams.get("page")));
  const lastWrittenQuery = useRef(searchParams.toString());

  const setKeyword = (value: string) => {
    setKeywordRaw(value);
    setPage(1);
  };
  const setScope = (value: ScopeFilter) => {
    setScopeRaw(value);
    setPage(1);
  };
  const setSource = (value: SourceFilter) => {
    setSourceRaw(value);
    setPage(1);
  };
  const setProtocol = (value: ProtocolFilter) => {
    setProtocolRaw(value);
    setPage(1);
  };
  const setShowHidden = (value: boolean) => {
    setShowHiddenRaw(value);
    setPage(1);
  };
  const setSort = (value: `${SortKey}:${SortDir}`) => {
    setSortRaw(value);
    setPage(1);
  };

  const [view, setView] = useState<ViewMode>(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 720px)").matches ? "cards" : "table",
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [exportOpen, setExportOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const { push } = useToast();

  useEffect(() => {
    const current = searchParams.toString();
    if (current === lastWrittenQuery.current) return;
    lastWrittenQuery.current = current;
    setKeywordRaw(searchParams.get("q") ?? "");
    setScopeRaw((() => {
      const value = searchParams.get("scope") ?? "";
      return value && value in scopeLabels ? (value as EndpointScope) : "ALL";
    })());
    setSourceRaw((() => {
      const value = searchParams.get("source") ?? "";
      return value && value in sourceLabels ? (value as EndpointSource) : "ALL";
    })());
    setProtocolRaw((() => {
      const value = searchParams.get("proto") ?? "";
      return value === "tcp" || value === "udp" || value === "sctp" ? value : "ALL";
    })());
    setShowHiddenRaw(searchParams.get("hidden") === "1");
    setSortRaw((() => {
      const value = searchParams.get("sort") ?? "";
      return sortOptions.some((option) => option.value === value)
        ? (value as `${SortKey}:${SortDir}`)
        : "service:asc";
    })());
    setPage(parsePage(searchParams.get("page")));
  }, [searchParams]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (keyword) next.set("q", keyword);
    if (scope !== "ALL") next.set("scope", scope);
    if (source !== "ALL") next.set("source", source);
    if (protocol !== "ALL") next.set("proto", protocol);
    if (showHidden) next.set("hidden", "1");
    if (sort !== "service:asc") next.set("sort", sort);
    if (page > 1) next.set("page", String(page));
    const query = next.toString();
    if (query === lastWrittenQuery.current) return;
    lastWrittenQuery.current = query;
    setSearchParams(next, { replace: true });
  }, [keyword, scope, source, protocol, showHidden, sort, page, setSearchParams]);

  useEffect(() => {
    if (!exportOpen) return;
    const first = exportRef.current?.querySelector<HTMLButtonElement>(".ep-export-menu button");
    window.setTimeout(() => first?.focus(), 0);
    const onPointerDown = (event: MouseEvent) => {
      if (!exportRef.current?.contains(event.target as Node)) setExportOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExportOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [exportOpen]);

  useEffect(() => {
    if (!helpOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!searchBoxRef.current?.contains(event.target as Node)) setHelpOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setHelpOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [helpOpen]);

  const scopeOptions = useMemo<Array<{ value: ScopeFilter; label: string }>>(() => {
    const present = new Set(endpoints.map((endpoint) => endpoint.scope));
    return [
      { value: "ALL", label: "全部" },
      ...(Object.keys(scopeLabels) as EndpointScope[])
        .filter((value) => present.has(value))
        .map((value) => ({ value, label: scopeLabels[value] })),
    ];
  }, [endpoints]);

  const sourceOptions = useMemo<Array<{ value: SourceFilter; label: string }>>(() => {
    const present = new Set(endpoints.map((endpoint) => endpoint.source));
    return [
      { value: "ALL", label: "全部" },
      ...(Object.keys(sourceLabels) as EndpointSource[])
        .filter((value) => present.has(value))
        .map((value) => ({ value, label: sourceLabels[value] })),
    ];
  }, [endpoints]);

  const networkById = useMemo(() => new Map(networks.map((item) => [item.id, item])), [networks]);
  const networkByName = useMemo(() => new Map(networks.map((item) => [item.name, item])), [networks]);

  const getNetwork = (endpoint: Endpoint) =>
    networkById.get(endpoint.networkId ?? "") ?? networkByName.get(endpoint.network);

  const visibleEndpoints = useMemo(() => {
    const includeHidden = showHidden || queryRequestsHidden(keyword);
    return endpoints.filter((endpoint) => {
      if (!includeHidden && endpoint.hidden) return false;
      if (scope !== "ALL" && endpoint.scope !== scope) return false;
      if (source !== "ALL" && endpoint.source !== source) return false;
      if (protocol !== "ALL" && endpoint.protocol !== protocol) return false;
      return matchesEndpointQuery(endpoint, keyword, endpoint.hidden);
    });
  }, [endpoints, keyword, scope, source, protocol, showHidden]);

  const visibleGroups = useMemo(() => groupEndpoints(visibleEndpoints), [visibleEndpoints]);
  const allGroups = useMemo(() => groupEndpoints(endpoints), [endpoints]);

  const sortedGroups = useMemo(() => {
    const [key, dir] = sort.split(":") as [SortKey, SortDir];
    const sorted = [...visibleGroups].sort((a, b) => compareGroups(a, b, key));
    return dir === "desc" ? sorted.reverse() : sorted;
  }, [visibleGroups, sort]);

  const totalPages = Math.max(1, Math.ceil(sortedGroups.length / pageSize));
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pagedGroups = useMemo(
    () => sortedGroups.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [sortedGroups, currentPage],
  );

  const hiddenCount = useMemo(
    () => endpoints.filter((endpoint) => endpoint.hidden).length,
    [endpoints],
  );

  const activeFilters = useMemo(() => {
    const parts: string[] = [];
    if (keyword.trim()) parts.push(`搜索 ${keyword.trim()}`);
    if (scope !== "ALL") parts.push(`作用域 ${scopeLabels[scope]}`);
    if (source !== "ALL") parts.push(`来源 ${sourceLabels[source]}`);
    if (protocol !== "ALL") parts.push(`协议 ${protocol.toUpperCase()}`);
    if (showHidden) parts.push("显示已隐藏");
    return parts;
  }, [keyword, scope, source, protocol, showHidden]);

  const selectedEndpoints = useMemo(
    () => endpoints.filter((endpoint) => selected.has(endpoint.id)),
    [selected, endpoints],
  );

  const visibleIds = useMemo(() => visibleEndpoints.map((endpoint) => endpoint.id), [visibleEndpoints]);

  useEffect(() => {
    setSelected((current) => {
      if (current.size === 0) return current;
      const visible = new Set(visibleIds);
      let changed = false;
      const next = new Set<string>();
      for (const id of current) {
        if (visible.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : current;
    });
  }, [visibleIds]);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));

  useEffect(() => {
    const input = selectAllRef.current;
    if (!input) return;
    const count = visibleIds.filter((id) => selected.has(id)).length;
    input.indeterminate = count > 0 && count < visibleIds.length;
  }, [visibleIds, selected]);

  const isGroupSelected = (group: EndpointGroup) =>
    group.endpoints.every((endpoint) => selected.has(endpoint.id));

  const selectedGroupCount = sortedGroups.filter(isGroupSelected).length;

  const toggleGroup = (group: EndpointGroup) => {
    setSelected((current) => {
      const next = new Set(current);
      const allSelected = group.endpoints.every((endpoint) => next.has(endpoint.id));
      for (const endpoint of group.endpoints) {
        if (allSelected) next.delete(endpoint.id);
        else next.add(endpoint.id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelected((current) => {
      const next = new Set(current);
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  };

  const clearFilters = () => {
    setKeywordRaw("");
    setScopeRaw("ALL");
    setSourceRaw("ALL");
    setProtocolRaw("ALL");
    setShowHiddenRaw(false);
    setSortRaw("service:asc");
    setPage(1);
  };

  const copySelection = async (mode: CopyMode) => {
    const targets = selectedEndpoints.length > 0 ? selectedEndpoints : visibleEndpoints;
    if (targets.length === 0) {
      push("没有可复制的端点", "warning");
      return;
    }

    const values = targets.map((endpoint) => {
      if (mode === "ip") return primaryIp(endpoint);
      if (mode === "url") return endpointUrl(endpoint);
      return endpointAddress(endpoint);
    });
    const unique = Array.from(new Set(values.filter((value) => value.length > 0)));
    const ok = await copyText(unique.join("\n"));
    const suffix = mode === "ip" ? "个 IP" : mode === "url" ? "个 URL" : "个 IP:Port";

    push(
      ok ? `已复制 ${unique.length} ${suffix}` : "浏览器阻止了剪贴板访问，请手动复制",
      ok ? "success" : "warning",
    );
  };

  const handleExport = (format: ExportFormat) => {
    if (exportTargets.length === 0) {
      push("没有可导出的端点", "warning");
      return;
    }
    const { label } = exportEndpoints(format, exportTargets, exportSuffix);
    setExportOpen(false);
    push(`已导出 ${exportTargets.length} 个端点为 ${label}`);
  };

  const toggleFavorite = async (group: EndpointGroup) => {
    const next = !group.favorite;
    const saved = await Promise.all(
      group.endpoints.map((endpoint) => updateEndpointMeta(endpoint.id, { favorite: next })),
    );
    const allSaved = saved.every(Boolean);
    push(
      allSaved
        ? `${next ? "已收藏" : "已取消收藏"} ${group.primary.service}`
        : `${next ? "收藏" : "取消收藏"} ${group.primary.service} 未完全保存，服务端状态可能稍后回滚`,
      allSaved ? "success" : "warning",
    );
  };

  const toggleHidden = async (group: EndpointGroup) => {
    const next = !group.hidden;
    const saved = await Promise.all(
      group.endpoints.map((endpoint) => updateEndpointMeta(endpoint.id, { hidden: next })),
    );
    const allSaved = saved.every(Boolean);
    push(
      allSaved
        ? `${next ? "已隐藏" : "已取消隐藏"} ${group.primary.service}`
        : `${next ? "隐藏" : "取消隐藏"} ${group.primary.service} 未完全保存，服务端状态可能稍后回滚`,
      allSaved ? "success" : "warning",
    );
  };

  const activeIndex = activeId
    ? sortedGroups.findIndex((group) => group.endpoints.some((endpoint) => endpoint.id === activeId))
    : -1;
  const activeGroup =
    activeIndex >= 0
      ? sortedGroups[activeIndex]
      : activeId
        ? allGroups.find((group) => group.endpoints.some((endpoint) => endpoint.id === activeId)) ?? null
        : null;
  const activeEndpoint =
    activeGroup?.primary ?? (activeId ? endpoints.find((endpoint) => endpoint.id === activeId) ?? null : null);

  const goToNeighbor = (offset: number) => {
    if (activeIndex < 0) return;
    const next = sortedGroups[activeIndex + offset];
    if (next) setActiveId(next.primary.id);
  };

  const exportTargets = selectedEndpoints.length > 0 ? selectedEndpoints : visibleEndpoints;
  const exportSuffix = selectedEndpoints.length > 0 ? "selected" : "filtered";

  return (
    <div className={classNames("page ep-page", selectedEndpoints.length > 0 && "ep-page-selected")}>
      <header className="page-head">
        <div>
          <h1 className="page-title">端点</h1>
          <p className="page-subtitle">
            {endpoints.length} 个端点
            {visibleGroups.length !== visibleEndpoints.length
              ? ` · 合并为 ${visibleGroups.length} 行`
              : ` · 显示 ${visibleGroups.length} 行`}
            {hiddenCount > 0 && <> · 隐藏 {hiddenCount}</>}
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn"
            onClick={() => void copySelection("address")}
            disabled={exportTargets.length === 0}
            title="复制选中端点，未选中时复制当前结果"
          >
            <Copy size={14} /> 复制地址
          </button>
          <div className="ep-export" ref={exportRef}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setExportOpen((value) => !value)}
              disabled={exportTargets.length === 0}
              aria-haspopup="menu"
              aria-expanded={exportOpen}
              title="导出选中端点，未选中时导出当前结果"
            >
              <Download size={14} /> 导出
            </button>
            {exportOpen && (
              <div
                className="ep-export-menu"
                role="menu"
                aria-label="导出格式"
                onKeyDown={(event) => {
                  const buttons = Array.from(
                    exportRef.current?.querySelectorAll<HTMLButtonElement>(".ep-export-menu button") ??
                      [],
                  );
                  const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    setExportOpen(false);
                    exportRef.current
                      ?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')
                      ?.focus();
                    return;
                  }
                  let next = current;
                  if (event.key === "ArrowDown") next = (current + 1) % buttons.length;
                  else if (event.key === "ArrowUp") next = (current - 1 + buttons.length) % buttons.length;
                  else if (event.key === "Home") next = 0;
                  else if (event.key === "End") next = buttons.length - 1;
                  else return;
                  event.preventDefault();
                  buttons[next]?.focus();
                }}
              >
                {(Object.keys(exportFormatLabels) as ExportFormat[]).map((format) => (
                  <button
                    key={format}
                    type="button"
                    role="menuitem"
                    onClick={() => handleExport(format)}
                  >
                    {exportFormatLabels[format]}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="ep-toolbar">
        <div className="ep-toolbar-row">
          <div className="ep-search" ref={searchBoxRef}>
            <Search size={15} />
            <input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索服务、IP 或端口"
              aria-label="搜索端点"
            />
            {keyword && (
              <button
                type="button"
                className="ep-search-clear"
                aria-label="清除搜索"
                title="清除搜索"
                onClick={() => setKeyword("")}
              >
                <X size={14} />
              </button>
            )}
            <button
              type="button"
              className="ep-search-help"
              aria-label="搜索语法"
              aria-expanded={helpOpen}
              aria-controls="ep-search-syntax"
              title="搜索语法"
              onClick={() => setHelpOpen((value) => !value)}
            >
              <CircleHelp size={14} />
            </button>
            {helpOpen && (
              <div className="ep-search-syntax" id="ep-search-syntax" role="note">
                <strong>搜索语法</strong>
                <dl>
                  <div><dt><code>:8080</code></dt><dd>端口或端口范围</dd></div>
                  <div><dt><code>ip:192.168.</code></dt><dd>IP 前缀</dd></div>
                  <div><dt><code>net:bridge</code></dt><dd>网络名</dd></div>
                  <div><dt><code>tag:media</code></dt><dd>标签</dd></div>
                  <div><dt><code>proto:udp</code></dt><dd>协议</dd></div>
                  <div><dt><code>scope:lan</code></dt><dd>作用域</dd></div>
                  <div><dt><code>source:published</code></dt><dd>来源</dd></div>
                  <div><dt><code>hidden:true</code></dt><dd>仅显示隐藏端点</dd></div>
                </dl>
              </div>
            )}
          </div>
          <div className="segmented ep-view-toggle" role="group" aria-label="视图切换">
            <button
              type="button"
              className={classNames(view === "table" && "is-active")}
              aria-pressed={view === "table"}
              onClick={() => setView("table")}
            >
              <List size={13} /> 表格
            </button>
            <button
              type="button"
              className={classNames(view === "cards" && "is-active")}
              aria-pressed={view === "cards"}
              onClick={() => setView("cards")}
            >
              <LayoutGrid size={13} /> 卡片
            </button>
          </div>
          <label className="ep-sort">
            <span>排序</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as `${SortKey}:${SortDir}`)}
              aria-label="端点排序"
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="ep-toolbar-row ep-filters">
          <div className="ep-filter-group">
            <span className="ep-filter-label">范围</span>
            {scopeOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={classNames("chip", scope === option.value && "is-active")}
                aria-pressed={scope === option.value}
                onClick={() => setScope(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="ep-filter-group">
            <span className="ep-filter-label">来源</span>
            {sourceOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={classNames("chip", source === option.value && "is-active")}
                aria-pressed={source === option.value}
                onClick={() => setSource(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="ep-filter-group">
            <span className="ep-filter-label">协议</span>
            {protocolOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={classNames("chip", protocol === option.value && "is-active")}
                aria-pressed={protocol === option.value}
                onClick={() => setProtocol(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={classNames("chip", showHidden && "is-active")}
            aria-pressed={showHidden}
            onClick={() => setShowHidden(!showHidden)}
          >
            <Eye size={12} /> 显示隐藏
          </button>

          {activeFilters.length > 0 && (
            <button type="button" className="chip" onClick={clearFilters} title="清除全部筛选">
              <RotateCcw size={12} /> 重置
            </button>
          )}
        </div>
      </div>

      {visibleEndpoints.length === 0 ? (
        <div className="holo-card ep-empty-wrap">
          <EmptyState
            title={
              endpoints.length === 0
                ? status === "degraded"
                  ? "Docker 暂不可用"
                  : "暂无端点"
                : "无匹配端点"
            }
            description={
              endpoints.length === 0
                ? status === "degraded"
                  ? "Docker 数据不可用。"
                  : "未读取到端点。"
                : undefined
            }
            action={
              endpoints.length === 0 ? (
                <button type="button" className="btn btn-sm" onClick={() => void refresh()}>
                  重新扫描
                </button>
              ) : (
                <button type="button" className="btn btn-sm" onClick={clearFilters}>
                  清除筛选
                </button>
              )
            }
          />
        </div>
      ) : view === "table" ? (
        <div className="table-wrap ep-table-wrap">
          <table className="data-table ep-table">
            <thead>
              <tr>
                <th scope="col" className="ep-col-select">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    className="ep-checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    aria-label="选择全部筛选结果（所有页）"
                    title="选择全部筛选结果（所有页）"
                  />
                </th>
                <th scope="col">状态</th>
                <th scope="col">服务 / 容器</th>
                <th scope="col">来源</th>
                <th scope="col">网络</th>
                <th scope="col">IP</th>
                <th scope="col">端口映射</th>
                <th scope="col">地址</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {pagedGroups.map((group) => {
                const endpoint = group.primary;
                const hidden = group.hidden;
                const favorite = group.favorite;
                const status = displayStatus(endpoint, hidden);
                const network = getNetwork(endpoint);
                const address = endpointAddress(endpoint);
                const url = group.url;
                const selectedRow = isGroupSelected(group);
                const protocolLabel = group.protocols.map((protocol) => protocol.toUpperCase()).join("+");
                const mappingPort = endpoint.containerPort ?? "—";

                return (
                  <tr
                    key={group.key}
                    className={classNames(
                      hidden && "is-hidden-row",
                      selectedRow && "is-selected",
                    )}
                  >
                    <td className="ep-col-select">
                      <input
                        type="checkbox"
                        className="ep-checkbox"
                        checked={selectedRow}
                        onChange={() => toggleGroup(group)}
                        aria-label={`选择 ${endpoint.service} ${endpoint.port} ${protocolLabel}`}
                      />
                    </td>
                    <td>
                      <span className="ep-status">
                        <StatusDot status={status.dot} pulse={status.dot === "running"} />
                        <span>{status.label}</span>
                      </span>
                    </td>
                    <td>
                      <div className="cell-service">
                        <span className="service-mark">{endpoint.service.slice(0, 1)}</span>
                        <div className="service-copy">
                          <strong>{endpoint.service}</strong>
                          <span title={`${endpoint.container} · ${endpoint.image}`}>
                            {endpoint.container !== "—" ? endpoint.container : endpoint.image}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="ep-source-cell">
                        {group.sources.map((source) => (
                          <Badge key={source} tone={sourceTone[source]} dot>
                            {sourceLabels[source]}
                          </Badge>
                        ))}
                        <span className="ep-scope-hint">{scopeLabels[endpoint.scope]}</span>
                      </div>
                    </td>
                    <td>
                      <div className="ep-net-cell">
                        <span className="mono">{endpoint.network}</span>
                        {network && <span className="ep-net-sub">{network.driver}</span>}
                      </div>
                    </td>
                    <td>
                      <div className="ip-list">
                        <span className="ip-primary">{primaryIp(endpoint)}</span>
                        {group.addressCount > 1 && (
                          <span className="ip-secondary" title="查看全部访问地址">
                            {group.addressCount} 个地址
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="ep-port-cell">
                        <span className="port-map">
                          <strong>{endpoint.port}</strong>
                          <em>→</em>
                          <span>
                            {mappingPort}
                            {group.protocols.length === 1 ? `/${group.protocols[0]}` : ""}
                          </span>
                        </span>
                        <div className="ep-protocol-cell">
                          {group.protocols.map((protocol) => (
                            <Badge key={protocol} tone={protocolTone[protocol]}>
                              {protocol.toUpperCase()}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </td>
                    <td>
                      <CopyButton
                        value={address}
                        variant="chip"
                        className="ep-address-copy"
                        toast={`已复制 ${address}`}
                      >
                        {address}
                      </CopyButton>
                    </td>
                    <td>
                      <div className="row-actions ep-row-actions">
                        {url ? (
                          <a
                            className="icon-btn"
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`打开 ${endpoint.service}`}
                            title="打开 URL"
                          >
                            <ExternalLink size={15} />
                          </a>
                        ) : (
                          <button
                            type="button"
                            className="icon-btn"
                            disabled
                            aria-label="无可用访问地址"
                            title="无可用访问地址"
                          >
                            <ExternalLink size={15} />
                          </button>
                        )}
                        <button
                          type="button"
                          className={classNames("icon-btn", favorite && "ep-icon-active")}
                          aria-label={favorite ? "取消收藏" : "收藏端点"}
                          aria-pressed={favorite}
                          title={favorite ? "取消收藏" : "收藏"}
                          onClick={() => void toggleFavorite(group)}
                        >
                          <Star size={15} fill={favorite ? "currentColor" : "none"} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={hidden ? "取消隐藏" : "隐藏端点"}
                          aria-pressed={hidden}
                          title={hidden ? "取消隐藏" : "隐藏"}
                          onClick={() => void toggleHidden(group)}
                        >
                          {hidden ? <Eye size={15} /> : <EyeOff size={15} />}
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="查看详情"
                          title="查看详情"
                          onClick={() => setActiveId(endpoint.id)}
                        >
                          <PanelRight size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ep-card-grid">
          {pagedGroups.map((group) => {
            const endpoint = group.primary;
            const hidden = group.hidden;
            const favorite = group.favorite;
            const status = displayStatus(endpoint, hidden);
            const address = endpointAddress(endpoint);
            const url = group.url;
            const selectedRow = isGroupSelected(group);
            const protocolLabel = group.protocols.map((protocol) => protocol.toUpperCase()).join("+");
            const tags = Array.from(new Set(group.endpoints.flatMap((item) => item.tags)));

            return (
              <article
                key={group.key}
                className={classNames(
                  "ep-card",
                  hidden && "is-hidden-row",
                  selectedRow && "is-selected",
                )}
              >
                <div className="ep-card-head">
                  <input
                    type="checkbox"
                    className="ep-checkbox"
                    checked={selectedRow}
                    onChange={() => toggleGroup(group)}
                    aria-label={`选择 ${endpoint.service} ${endpoint.port} ${protocolLabel}`}
                  />
                  <span className="service-mark">{endpoint.service.slice(0, 1)}</span>
                  <div className="ep-card-title">
                    <strong>{endpoint.service}</strong>
                    <span title={`${endpoint.container} · ${endpoint.image}`}>
                      {endpoint.container !== "—" ? endpoint.container : endpoint.image}
                    </span>
                  </div>
                </div>

                <div className="ep-card-address">
                  <span>{address}</span>
                  <CopyButton
                    value={address}
                    variant="ghost"
                    iconOnly
                    title="复制端点"
                    toast={`已复制 ${address}`}
                  />
                </div>

                <div className="ep-card-badges">
                  {group.sources.map((source) => (
                    <Badge key={source} tone={sourceTone[source]} dot>
                      {sourceLabels[source]}
                    </Badge>
                  ))}
                  <Badge tone="blue">{scopeLabels[endpoint.scope]}</Badge>
                  {group.protocols.map((protocol) => (
                    <Badge key={protocol} tone={protocolTone[protocol]}>
                      {protocol.toUpperCase()}
                    </Badge>
                  ))}
                  {group.addressCount > 1 && <Badge tone="muted">{group.addressCount} 个地址</Badge>}
                  <span className="ep-status">
                    <StatusDot status={status.dot} />
                    <span>{status.label}</span>
                  </span>
                </div>

                {tags.length > 0 && (
                  <div className="ep-card-tags" title={tags.map((tag) => `#${tag}`).join(" · ")}>
                    {tags.slice(0, 3).map((tag) => (
                      <span className="ep-tag" key={tag}>
                        #{tag}
                      </span>
                    ))}
                    {tags.length > 3 && (
                      <span className="ep-tag ep-tag-more">+{tags.length - 3}</span>
                    )}
                  </div>
                )}

                <div className="ep-card-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setActiveId(endpoint.id)}
                  >
                    <PanelRight size={13} /> 详情
                  </button>
                  {url ? (
                    <a className="btn btn-sm" href={url} target="_blank" rel="noreferrer">
                      <ExternalLink size={13} /> 打开
                    </a>
                  ) : (
                    <span className="btn btn-sm is-disabled" aria-disabled="true">
                      <ExternalLink size={13} /> 无地址
                    </span>
                  )}
                  <button
                    type="button"
                    className={classNames("icon-btn", favorite && "ep-icon-active")}
                    aria-label={favorite ? "取消收藏" : "收藏端点"}
                    aria-pressed={favorite}
                    title={favorite ? "取消收藏" : "收藏"}
                    onClick={() => void toggleFavorite(group)}
                  >
                    <Star size={15} fill={favorite ? "currentColor" : "none"} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={hidden ? "取消隐藏" : "隐藏端点"}
                    aria-pressed={hidden}
                    title={hidden ? "取消隐藏" : "隐藏"}
                    onClick={() => void toggleHidden(group)}
                  >
                    {hidden ? <Eye size={15} /> : <EyeOff size={15} />}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {sortedGroups.length > pageSize && (
        <nav className="ep-pagination" aria-label="端点分页">
          <span className="ep-pagination-info">
            第 {currentPage} / {totalPages} 页 · 共 {sortedGroups.length} 行
          </span>
          <div className="ep-pagination-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPage(1)}
              disabled={currentPage <= 1}
            >
              首页
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPage(currentPage - 1)}
              disabled={currentPage <= 1}
            >
              上一页
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
            >
              下一页
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPage(totalPages)}
              disabled={currentPage >= totalPages}
            >
              末页
            </button>
          </div>
        </nav>
      )}

      {selectedEndpoints.length > 0 && (
        <div className="ep-bulk-bar" role="region" aria-label="批量操作">
          <div className="ep-bulk-count" aria-live="polite">
            <CheckCheck size={14} /> 已选 <strong>{selectedGroupCount}</strong> 行
          </div>
          <button
            type="button"
            className="copy-btn"
            onClick={() => void copySelection("ip")}
            title="复制选中端点的 IP"
          >
            <Copy size={13} />
            <span>复制 IP</span>
          </button>
          <button
            type="button"
            className="copy-btn"
            onClick={() => void copySelection("address")}
            title="复制选中端点的 IP:Port"
          >
            <Copy size={13} />
            <span>复制端点</span>
          </button>
          <button
            type="button"
            className="copy-btn"
            onClick={() => void copySelection("url")}
            title="复制选中端点的 URL"
          >
            <Copy size={13} />
            <span>复制 URL</span>
          </button>
          <button
            type="button"
            className="copy-btn"
            onClick={() => handleExport("json")}
            title="导出选中端点为 JSON"
          >
            <Download size={13} />
            <span>导出 JSON</span>
          </button>
          <button
            type="button"
            className="copy-btn"
            onClick={() => setSelected(new Set())}
            title="清除选择"
          >
            <X size={13} />
            <span>清除</span>
          </button>
        </div>
      )}

      {activeEndpoint && activeGroup && (
        <EndpointDrawer
          endpoint={activeEndpoint}
          group={activeGroup.endpoints}
          network={getNetwork(activeEndpoint)}
          hidden={activeGroup.hidden}
          favorite={activeGroup.favorite}
          onClose={() => setActiveId(null)}
          onToggleFavorite={() => void toggleFavorite(activeGroup)}
          onToggleHidden={() => void toggleHidden(activeGroup)}
          onPrev={activeIndex > 0 ? () => goToNeighbor(-1) : undefined}
          onNext={
            activeIndex >= 0 && activeIndex < sortedGroups.length - 1
              ? () => goToNeighbor(1)
              : undefined
          }
        />
      )}
    </div>
  );
}
