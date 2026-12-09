import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  Boxes,
  Cable,
  Clock3,
  Download,
  ExternalLink,
  Minus,
  Network,
  Plus,
  PlusCircle,
  RefreshCw,
  TriangleAlert,
  Waypoints,
} from "lucide-react";

import { CountUp } from "../components/overview/CountUp";
import { DistributionPanel } from "../components/overview/DistributionPanel";
import { NetworkRadar } from "../components/overview/NetworkRadar";
import { Badge } from "../components/ui/Badge";
import { CopyButton } from "../components/ui/CopyButton";
import { EmptyState } from "../components/ui/EmptyState";
import { HoloCard } from "../components/ui/HoloCard";
import { SectionHeader } from "../components/ui/SectionHeader";
import { StatusDot } from "../components/ui/StatusDot";
import { useToast } from "../components/ui/Toast";
import { useContainers, useData, useEndpoints, useHostInfo, useNetworks, useOverview } from "../data/DataProvider";
import { groupEndpoints } from "../components/endpoint/grouping";
import { findPortConflicts } from "../lib/conflicts";
import { endpointStatusLabel } from "../lib/format";
import {
  endpointAddress,
  endpointUrl,
  primaryIp,
  sourceLabels,
} from "../lib/format";
import type { RecentEvent } from "../types";
import "../components/overview/overview.css";

type MetricTone = "up" | "warn" | "danger";
type MetricGlow = "none" | "cyan" | "amber" | "danger" | "green";

interface MetricItem {
  key: string;
  label: string;
  value: number;
  icon: typeof Boxes;
  foot: string;
  to: string;
  tone?: MetricTone;
  glow?: MetricGlow;
  cardClass?: string;
}

type AttentionSeverity = "danger" | "warning";

interface AttentionItem {
  id: string;
  severity: AttentionSeverity;
  title: string;
  detail: string;
  actionLabel: string;
  to: string;
  icon: typeof TriangleAlert;
}

const eventIcons: Record<RecentEvent["type"], typeof Plus> = {
  added: Plus,
  removed: Minus,
  changed: RefreshCw,
  warning: TriangleAlert,
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "??";
  if (parts.length > 1) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

export function OverviewPage() {
  const host = useHostInfo();
  const overview = useOverview();
  const endpoints = useEndpoints();
  const networks = useNetworks();
  const containers = useContainers();
  const { refresh } = useData();
  const { push } = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const stats = overview.counts;
  const recentEvents = overview.recent;
  const quickAccess = overview.favorites.filter((endpoint) => !endpoint.hidden);
  const quickGroups = useMemo(() => groupEndpoints(quickAccess), [quickAccess]);
  const portConflicts = useMemo(() => findPortConflicts(endpoints), [endpoints]);
  const portConflict = portConflicts[0] ?? null;

  const tcpCount = endpoints.filter((endpoint) => endpoint.protocol === "tcp").length;
  const udpCount = endpoints.filter((endpoint) => endpoint.protocol === "udp").length;
  const ipChange = recentEvents.find((event) => event.type === "changed");
  const staleEndpoint = endpoints.find((endpoint) => endpoint.status === "stale");
  const overlapNetwork = networks.find((network) => Boolean(network.warning));
  const latestAdded = recentEvents.find((event) => event.type === "added");

  const attentionItems: AttentionItem[] = [];

  if (portConflict) {
    attentionItems.push({
      id: "port-conflict",
      severity: "danger",
      title: `${portConflict.port}/${portConflict.protocol} 端口冲突`,
      detail: `${portConflict.services.join("、")} 使用了同一端口`,
      actionLabel: "查看端点",
      to: `/endpoints?q=${encodeURIComponent(`:${portConflict.port}`)}`,
      icon: TriangleAlert,
    });
  }

  if (overlapNetwork) {
    attentionItems.push({
      id: "subnet-overlap",
      severity: "danger",
      title: `${overlapNetwork.name} 子网重叠`,
      detail: overlapNetwork.warning ?? `${overlapNetwork.subnet} 与现有子网重叠`,
      actionLabel: "查看网络",
      to: "/networks",
      icon: Waypoints,
    });
  }

  if (staleEndpoint) {
    attentionItems.push({
      id: "stale-endpoint",
      severity: "warning",
      title: `${staleEndpoint.service} 端口未监听`,
      detail: `${endpointAddress(staleEndpoint)} · ${staleEndpoint.note ?? "标记为最后已知状态"}`,
      actionLabel: "查看端点",
      to: `/endpoints?q=${encodeURIComponent(staleEndpoint.service)}`,
      icon: Clock3,
    });
  }

  if (ipChange) {
    attentionItems.push({
      id: "ip-change",
      severity: "warning",
      title: ipChange.title,
      detail: ipChange.detail,
      actionLabel: "查看端点",
      to: "/endpoints",
      icon: RefreshCw,
    });
  }

  const knownWarningTypes = new Set(["SUBNET_OVERLAP", "PORT_CONFLICT"]);
  for (const warning of overview.warnings) {
    if (knownWarningTypes.has(warning.type)) continue;
    attentionItems.push({
      id: `warning-${warning.type}`,
      severity: warning.severity === "danger" ? "danger" : "warning",
      title: warning.title ?? "运行异常",
      detail: warning.message || warning.detail || "",
      actionLabel: "查看设置",
      to: "/settings",
      icon: TriangleAlert,
    });
  }

  const metrics: MetricItem[] = [
    {
      key: "containers",
      label: "容器",
      value: stats.containers,
      icon: Boxes,
      foot: `${containers.filter((container) => container.state === "running").length} 运行中`,
      to: "/endpoints",
    },
    {
      key: "endpoints",
      label: "端点",
      value: stats.endpoints,
      icon: Cable,
      foot: `${tcpCount} TCP · ${udpCount} UDP`,
      to: "/endpoints",
    },
    {
      key: "networks",
      label: "网络",
      value: stats.networks,
      icon: Network,
      foot: networks.length > 0 ? `${new Set(networks.map((network) => network.driver)).size} 种驱动` : "未读取网络",
      to: "/networks",
    },
    {
      key: "conflicts",
      label: "冲突",
      value: portConflicts.length,
      icon: TriangleAlert,
      foot: portConflict ? `${portConflict.port}/${portConflict.protocol} 待处理` : "无端口冲突",
      to: "/ports",
      tone: portConflicts.length > 0 ? "danger" : undefined,
      glow: portConflicts.length > 0 ? "danger" : "none",
      cardClass: portConflicts.length > 0 ? "ov-metric-danger" : "",
    },
    {
      key: "newToday",
      label: "今日新增",
      value: stats.newToday,
      icon: PlusCircle,
      foot: latestAdded ? `最近发现 ${latestAdded.at}` : "今日新发现",
      to: "/endpoints",
      tone: stats.newToday > 0 ? "up" : undefined,
    },
    {
      key: "ipChanges",
      label: "IP 变化",
      value: stats.ipChanges,
      icon: ArrowLeftRight,
      foot: ipChange ? ipChange.title : "24 小时内",
      to: "/networks",
      tone: stats.ipChanges > 0 ? "warn" : undefined,
      glow: stats.ipChanges > 0 ? "amber" : "none",
      cardClass: stats.ipChanges > 0 ? "ov-metric-warn" : "",
    },
  ];

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshKey((current) => current + 1);
    await refresh();
    setRefreshing(false);
  };

  const exportSnapshot = () => {
    const snapshot = {
      generatedAt: new Date().toISOString(),
      host: host.name,
      dockerVersion: host.dockerVersion,
      stats,
      quickAccess: quickAccess.map((endpoint) => ({
        service: endpoint.service,
        address: endpointAddress(endpoint),
        url: endpointUrl(endpoint),
      })),
      attention: attentionItems.map(({ title, detail, severity }) => ({ title, detail, severity })),
      recent: recentEvents,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `docklens-overview-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    push("已导出概览快照");
  };

  return (
    <div className="page ov-page">
      <header className="page-head">
        <div>
          <h1 className="page-title">总览</h1>
          <p className="page-subtitle">容器、网络与访问地址</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={exportSnapshot}>
            <Download size={14} aria-hidden="true" />
            导出
          </button>
          <button
            type="button"
            className={`btn btn-primary ${refreshing ? "is-spinning" : ""}`}
            onClick={handleRefresh}
            disabled={refreshing}
            aria-label="刷新概览数据"
          >
            <RefreshCw size={14} aria-hidden="true" />
            {refreshing ? "扫描中" : "刷新"}
          </button>
        </div>
      </header>

      <div className="metric-grid" key={refreshKey} aria-busy={refreshing}>
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <Link key={metric.key} to={metric.to} className="ov-metric-link">
              <HoloCard
                className={`metric-card ov-metric ${metric.cardClass ?? ""}`}
                glow={metric.glow ?? "none"}
                interactive
              >
                <div className="metric-label">
                  <Icon size={14} aria-hidden="true" />
                  {metric.label}
                </div>
                <div className="metric-value">
                  <CountUp value={metric.value} />
                </div>
                <div className={`metric-foot ${metric.tone ? `metric-trend-${metric.tone}` : ""}`}>
                  <span>{metric.foot}</span>
                </div>
              </HoloCard>
            </Link>
          );
        })}
      </div>

      <div className="ov-scan-grid">
        <NetworkRadar endpoints={endpoints} />
        <DistributionPanel endpoints={endpoints} networks={networks} />
      </div>

      <div className="ov-lower-grid">
        <section className="ov-section">
          <SectionHeader
            title="快捷访问"
            action={
              <Link className="btn btn-sm" to="/endpoints">
                全部
              </Link>
            }
          />
          {quickGroups.length > 0 ? (
            <div className="ov-quick-grid">
              {quickGroups.map((group) => {
                const endpoint = group.primary;
                const protocolLabel = group.protocols
                  .map((protocol) => protocol.toUpperCase())
                  .join("+");
                const address = endpointAddress(endpoint);
                return (
                  <HoloCard key={group.key} interactive className="ov-quick-card">
                    <div className="ov-quick-top">
                      <span className="ov-quick-mark" aria-hidden="true">
                        {initials(endpoint.service)}
                      </span>
                      <div className="ov-quick-copy">
                        <strong>{endpoint.service}</strong>
                        <span>
                          {endpoint.stack ? `${endpoint.stack} · ` : ""}
                          {endpoint.network}
                        </span>
                      </div>
                      <span className="ov-quick-status">
                        <StatusDot status={endpoint.status} />
                        {endpointStatusLabel(endpoint)}
                      </span>
                    </div>

                    <div className="ov-quick-address">
                      <span className="mono">{address}</span>
                      <span className="ov-quick-port">
                        {endpoint.containerPort ? `${endpoint.containerPort}/${protocolLabel}` : protocolLabel}
                      </span>
                    </div>

                    <div className="ov-quick-badges">
                      {group.protocols.map((protocol) => (
                        <Badge key={protocol} tone="cyan" dot>
                          {protocol.toUpperCase()}
                        </Badge>
                      ))}
                      {group.sources.map((source) => (
                        <Badge key={source} tone="blue">
                          {sourceLabels[source]}
                        </Badge>
                      ))}
                      {group.addressCount > 1 && <Badge tone="muted">{group.addressCount} 个地址</Badge>}
                      {endpoint.scope === "HOST_NET" && <Badge tone="violet">host 网络</Badge>}
                    </div>

                    <div className="ov-quick-actions">
                      <CopyButton
                        value={primaryIp(endpoint)}
                        label="复制 IP"
                        variant="ghost"
                        toast={`已复制 ${primaryIp(endpoint)}`}
                      />
                      <CopyButton
                        value={address}
                        label="复制端点"
                        variant="ghost"
                        toast={`已复制 ${address}`}
                      />
                      {group.url ? (
                        <a
                          className="btn btn-sm btn-primary ov-quick-open"
                          href={group.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`打开 ${endpoint.service}`}
                        >
                          <ExternalLink size={13} aria-hidden="true" />
                          打开
                        </a>
                      ) : (
                        <span className="btn btn-sm ov-quick-open is-disabled" aria-disabled="true">
                          无地址
                        </span>
                      )}
                    </div>
                  </HoloCard>
                );
              })}
            </div>
          ) : (
            <HoloCard className="ov-quick-empty">
              <EmptyState
                compact
                title="暂无收藏端点"
                action={
                  <Link className="btn btn-sm" to="/endpoints">
                    去收藏端点
                  </Link>
                }
              />
            </HoloCard>
          )}
        </section>

        <section className="ov-section">
          <SectionHeader
            title="待处理"
            action={
              <Badge tone={attentionItems.length > 0 ? "amber" : "muted"}>
                {attentionItems.length} 项
              </Badge>
            }
          />
          <HoloCard className="ov-attention-card">
            <div className="ov-attention-list">
              {attentionItems.length === 0 && (
                <p className="ov-attention-empty">无待处理项</p>
              )}
              {attentionItems.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.id} className={`ov-attention-item is-${item.severity}`}>
                    <span className="ov-attention-icon" aria-hidden="true">
                      <Icon size={15} />
                    </span>
                    <div className="ov-attention-copy">
                      <div className="ov-attention-title">
                        <span>{item.title}</span>
                        <span className={`badge ${item.severity === "danger" ? "badge-red" : "badge-amber"}`}>
                          {item.severity === "danger" ? "高危" : "注意"}
                        </span>
                      </div>
                      <p className="ov-attention-detail">{item.detail}</p>
                    </div>
                    <Link
                      className="ov-attention-link"
                      to={item.to}
                      aria-label={`${item.actionLabel}：${item.title}`}
                    >
                      {item.actionLabel}
                      <ArrowRight size={12} aria-hidden="true" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </HoloCard>
        </section>
      </div>

      <section className="ov-section">
        <SectionHeader title="最近变化" />
        <HoloCard className="ov-timeline-card">
          <ol className="ov-timeline" aria-label="最近变化">
            {recentEvents.length === 0 && (
              <li className="ov-timeline-empty">暂无变化。</li>
            )}
            {recentEvents.map((event) => {
              const Icon = eventIcons[event.type];
              return (
                <li key={event.id} className={`ov-timeline-item ov-event-${event.type}`}>
                  <span className="ov-timeline-node" aria-hidden="true">
                    <Icon size={13} />
                  </span>
                  <div className="ov-timeline-copy">
                    <strong>{event.title}</strong>
                    <span>{event.detail}</span>
                  </div>
                  <span className="ov-timeline-time mono">{event.at}</span>
                </li>
              );
            })}
          </ol>
        </HoloCard>
      </section>

    </div>
  );
}
