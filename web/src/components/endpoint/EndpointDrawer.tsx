import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Eye, EyeOff, Star, X } from "lucide-react";
import type { Endpoint, NetworkInfo } from "../../types";
import { useContainers } from "../../data/DataProvider";
import { collectGroupAddresses } from "./grouping";
import {
  accessIpKindLabels,
  classNames,
  endpointAddress,
  endpointStatusLabel,
  endpointUrl,
  primaryIp,
  scopeLabels,
  sourceLabels,
} from "../../lib/format";
import { Badge } from "../ui/Badge";
import { CopyButton } from "../ui/CopyButton";
import { StatusDot } from "../ui/StatusDot";

interface EndpointDrawerProps {
  endpoint: Endpoint;
  group?: Endpoint[];
  network?: NetworkInfo;
  hidden: boolean;
  favorite: boolean;
  onClose: () => void;
  onToggleFavorite: () => void;
  onToggleHidden: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}

type TabKey = "overview" | "ports" | "network" | "tags";

const tabs: Array<{ key: TabKey; label: string }> = [
  { key: "overview", label: "概览" },
  { key: "ports", label: "端口" },
  { key: "network", label: "网络" },
  { key: "tags", label: "标签" },
];

function formatAddress(ip: string, port: number): string {
  return `${ip.includes(":") ? `[${ip}]` : ip}:${port}`;
}

export function EndpointDrawer({
  endpoint,
  group: groupProp,
  network,
  hidden,
  favorite,
  onClose,
  onToggleFavorite,
  onToggleHidden,
  onPrev,
  onNext,
}: EndpointDrawerProps) {
  const [tab, setTab] = useState<TabKey>("overview");
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);
  const containers = useContainers();
  const group = groupProp && groupProp.length > 0 ? groupProp : [endpoint];
  const protocolOrder: Record<Endpoint["protocol"], number> = { tcp: 0, udp: 1, sctp: 2 };
  const protocols = Array.from(new Set(group.map((item) => item.protocol))).sort(
    (a, b) => protocolOrder[a] - protocolOrder[b],
  );
  const protocolLabel = protocols.map((protocol) => protocol.toUpperCase()).join(" + ");
  const mappings = Array.from(
    group.reduce((map, item) => {
      const key = `${item.protocol}|${item.port}|${item.containerPort ?? ""}`;
      const current = map.get(key);
      if (current) current.sources.add(item.source);
      else map.set(key, { item, sources: new Set([item.source]) });
      return map;
    }, new Map<string, { item: Endpoint; sources: Set<Endpoint["source"]> }>()),
  ).map(([, value]) => value);

  useEffect(() => {
    setTab("overview");
  }, [endpoint.id]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    return () => {
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const root = drawerRef.current;
      if (!root) return;
      const focusable = Array.from(
        root.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]"),
      ).filter(
        (element) =>
          !element.hasAttribute("disabled") &&
          element.tabIndex >= 0 &&
          element.getClientRects().length > 0,
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!root.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    closeRef.current?.focus();
  }, [endpoint.id]);

  const preferredIp = primaryIp(endpoint);
  const groupAddresses = collectGroupAddresses(group);
  const accessIps = groupAddresses.length
    ? groupAddresses
    : preferredIp
      ? [{ ip: preferredIp, kind: "lan" as const, preferred: true }]
      : [];

  const containerInfo = containers.find(
    (item) =>
      item.name === endpoint.container ||
      item.service === endpoint.container ||
      item.service === endpoint.service,
  );
  const containerNetwork =
    containerInfo?.networks.find((item) => item.name === endpoint.network) ??
    containerInfo?.networks[0];
  const networkContainerIp = network?.usedIps.find(
    (item) => item.container === endpoint.container,
  )?.ip;
  const containerIp =
    containerNetwork?.ip ??
    networkContainerIp ??
    (endpoint.container === "—" ? "—" : endpoint.ip);

  const statusDot = hidden || endpoint.status === "hidden"
    ? "hidden"
    : endpoint.source === "INFERRED"
      ? "inferred"
      : endpoint.status;
  const statusText = endpointStatusLabel(endpoint);

  const autoTags = useMemo(
    () => [
      `stack:${endpoint.stack ?? "未归类"}`,
      `proto:${protocols.join("+")}`,
      ...Array.from(new Set(group.map((item) => `source:${sourceLabels[item.source]}`))),
    ],
    [endpoint, group, protocolLabel],
  );

  return (
    <>
      <div className="drawer-scrim" aria-hidden="true" onClick={onClose} />
      <aside
        ref={drawerRef}
        className="drawer ep-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ep-drawer-title"
      >
        <div className="drawer-head">
          <div>
            <div className="ep-drawer-eyebrow">端点详情</div>
            <h2 className="ep-drawer-title" id="ep-drawer-title">
              {endpoint.service}
            </h2>
            <p className="ep-drawer-sub">
              {protocolLabel} · {endpointAddress(endpoint)} · {endpoint.container}
            </p>
          </div>
          <div className="ep-drawer-head-actions">
            <button
              type="button"
              className="icon-btn"
              aria-label="上一个端点"
              title="上一个端点"
              disabled={!onPrev}
              onClick={onPrev}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="下一个端点"
              title="下一个端点"
              disabled={!onNext}
              onClick={onNext}
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              className={classNames("icon-btn", favorite && "ep-icon-active")}
              aria-label={favorite ? "取消收藏" : "收藏端点"}
              aria-pressed={favorite}
              title={favorite ? "取消收藏" : "收藏"}
              onClick={onToggleFavorite}
            >
              <Star size={15} fill={favorite ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={hidden ? "取消隐藏" : "隐藏端点"}
              aria-pressed={hidden}
              title={hidden ? "取消隐藏" : "隐藏"}
              onClick={onToggleHidden}
            >
              {hidden ? <Eye size={15} /> : <EyeOff size={15} />}
            </button>
            <button
              ref={closeRef}
              type="button"
              className="icon-btn"
              aria-label="关闭详情"
              title="关闭"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div
          className="drawer-tabs"
          role="tablist"
          aria-label="端点详情标签"
          onKeyDown={(event) => {
            const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
            if (!keys.includes(event.key)) return;
            event.preventDefault();
            const buttons = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
            );
            const current = buttons.findIndex((button) => button === document.activeElement);
            let next = current;
            if (event.key === "Home") next = 0;
            else if (event.key === "End") next = buttons.length - 1;
            else if (event.key === "ArrowLeft") next = (current - 1 + buttons.length) % buttons.length;
            else next = (current + 1) % buttons.length;
            buttons[next]?.focus();
            setTab(tabs[next].key);
          }}
        >
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              id={`ep-tab-${item.key}`}
              aria-selected={tab === item.key}
              aria-controls="ep-panel-detail"
              tabIndex={tab === item.key ? 0 : -1}
              className={classNames("drawer-tab", tab === item.key && "is-active")}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="drawer-body">
          <div
            role="tabpanel"
            id="ep-panel-detail"
            aria-labelledby={`ep-tab-${tab}`}
            className="ep-tab-panel"
          >
            {tab === "overview" && (
              <div className="ep-drawer-panel">
                <div className="detail-grid">
                  <div className="detail-item">
                    <span>服务</span>
                    <strong>{endpoint.service}</strong>
                  </div>
                  <div className="detail-item">
                    <span>容器</span>
                    <strong>{endpoint.container}</strong>
                  </div>
                  <div className="detail-item">
                    <span>镜像</span>
                    <strong className="mono">{endpoint.image}</strong>
                  </div>
                  <div className="detail-item">
                    <span>Stack</span>
                    <strong>{endpoint.stack ?? "—"}</strong>
                  </div>
                  <div className="detail-item">
                    <span>作用域</span>
                    <strong>{scopeLabels[endpoint.scope]}</strong>
                  </div>
                  <div className="detail-item">
                    <span>协议</span>
                    <strong>{protocolLabel}</strong>
                  </div>
                  <div className="detail-item">
                    <span>来源</span>
                    <strong>
                      {Array.from(new Set(group.map((item) => sourceLabels[item.source]))).join(" / ")}
                    </strong>
                  </div>
                  <div className="detail-item">
                    <span>可信度</span>
                    <strong className="mono">{endpoint.confidence}%</strong>
                  </div>
                  <div className="detail-item">
                    <span>状态</span>
                    <strong className="ep-status-inline">
                      <StatusDot status={statusDot} pulse={statusDot === "running"} />
                      <span>{statusText}</span>
                    </strong>
                  </div>
                  <div className="detail-item">
                    <span>最近刷新</span>
                    <strong className="mono">{endpoint.updatedAt}</strong>
                  </div>
                </div>

                {endpoint.note && <div className="ep-drawer-note">{endpoint.note}</div>}

                <div className="ep-drawer-actions">
                  <CopyButton
                    value={endpointAddress(endpoint)}
                    variant="solid"
                    label="复制端点"
                    toast={`已复制 ${endpointAddress(endpoint)}`}
                  />
                  <CopyButton
                    value={endpointUrl(endpoint)}
                    variant="ghost"
                    label="复制 URL"
                    toast={`已复制 ${endpointUrl(endpoint)}`}
                  />
                  {endpointUrl(endpoint) ? (
                    <a
                      className="btn"
                      href={endpointUrl(endpoint)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink size={14} /> 打开 URL
                    </a>
                  ) : (
                    <span className="btn is-disabled" aria-disabled="true">
                      <ExternalLink size={14} /> 无可用地址
                    </span>
                  )}
                </div>
              </div>
            )}

            {tab === "ports" && (
              <div className="ep-drawer-panel">
                <div className="port-diagram">
                  <span>{endpointAddress(endpoint)}</span>
                  <span className="arrow">→</span>
                  <span>
                    {endpoint.containerPort ?? endpoint.port}/{protocolLabel}
                  </span>
                </div>

                <div className="ep-drawer-section">
                  <div className="ep-section-head">
                    <span className="ep-drawer-section-title">访问地址</span>
                    <span className="small muted">{accessIps.length} 个</span>
                  </div>
                  <div className="ep-address-list">
                    {accessIps.map((item) => {
                      const address = formatAddress(item.ip, endpoint.port);
                      return (
                        <div
                          className="ep-address-row"
                          key={`${item.ip}-${item.kind}-${item.iface ?? ""}`}
                        >
                          <div className="ep-address-main">
                            <strong>{address}</strong>
                            <span>
                              {accessIpKindLabels[item.kind] ?? item.kind}
                              {item.iface ? ` · ${item.iface}` : ""}
                              {item.preferred ? " · 首选" : ""}
                            </span>
                          </div>
                          <CopyButton
                            value={address}
                            variant="chip"
                            iconOnly
                            title={`复制 ${address}`}
                            toast={`已复制 ${address}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="ep-drawer-section">
                  <div className="ep-section-head">
                    <span className="ep-drawer-section-title">URL</span>
                  </div>
                  <div className="ep-address-row">
                    <div className="ep-address-main">
                      <strong>{endpointUrl(endpoint) || "未获取可用 URL"}</strong>
                      <span>{endpoint.url ? "配置" : "推断"}</span>
                    </div>
                    {endpointUrl(endpoint) && (
                      <div className="ep-address-actions">
                        <CopyButton
                          value={endpointUrl(endpoint)}
                          variant="chip"
                          iconOnly
                          title="复制 URL"
                          toast={`已复制 ${endpointUrl(endpoint)}`}
                        />
                        <a
                          className="icon-btn"
                          href={endpointUrl(endpoint)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="打开 URL"
                          title="打开 URL"
                        >
                          <ExternalLink size={14} />
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                <div className="ep-drawer-section">
                  <div className="ep-section-head">
                    <span className="ep-drawer-section-title">端口映射</span>
                    <span className="small muted">{mappings.length} 个协议映射</span>
                  </div>
                  {mappings.map(({ item, sources }) => {
                    const mapping = `${item.port}/${item.protocol} → ${
                      item.containerPort ?? "—"
                    }/${item.protocol}`;
                    const sourceText = Array.from(sources)
                      .map((source) => sourceLabels[source])
                      .join(" / ");
                    return (
                      <div className="ep-address-row" key={`${item.protocol}-${item.containerPort ?? ""}`}>
                        <div className="ep-address-main">
                          <strong>{mapping}</strong>
                          <span>{sourceText} · 宿主 → 容器</span>
                        </div>
                        <CopyButton
                          value={mapping}
                          variant="chip"
                          iconOnly
                          title={`复制 ${item.protocol.toUpperCase()} 映射`}
                          toast="已复制端口映射"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === "network" && (
              <div className="ep-drawer-panel">
                <div className="detail-grid">
                  <div className="detail-item">
                    <span>网络</span>
                    <strong>{network?.name ?? endpoint.network}</strong>
                  </div>
                  <div className="detail-item">
                    <span>驱动</span>
                    <strong>{network?.driver ?? "未知"}</strong>
                  </div>
                  <div className="detail-item">
                    <span>容器 IP</span>
                    <strong className="mono">{containerIp}</strong>
                  </div>
                  <div className="detail-item">
                    <span>绑定 IP</span>
                    <strong className="mono">{endpoint.ip}</strong>
                  </div>
                  <div className="detail-item">
                    <span>网关</span>
                    <strong className="mono">{network?.gateway ?? "—"}</strong>
                  </div>
                  <div className="detail-item">
                    <span>子网</span>
                    <strong className="mono">{network?.subnet ?? "—"}</strong>
                  </div>
                  <div className="detail-item">
                    <span>作用域</span>
                    <strong>{scopeLabels[endpoint.scope]}</strong>
                  </div>
                  <div className="detail-item">
                    <span>网络 ID</span>
                    <strong className="mono">{endpoint.networkId ?? network?.id ?? "—"}</strong>
                  </div>
                  <div className="detail-item">
                    <span>网络容器数</span>
                    <strong className="mono">{network ? network.containerCount : "—"}</strong>
                  </div>
                </div>
                {network?.internal && (
                  <div className="ep-drawer-note">internal 网络，无法访问外网</div>
                )}
              </div>
            )}

            {tab === "tags" && (
              <div className="ep-drawer-panel">
                <div className="ep-drawer-section">
                  <div className="ep-section-head">
                    <span className="ep-drawer-section-title">标签</span>
                    <span className="small muted">{endpoint.tags.length} 个</span>
                  </div>
                  {endpoint.tags.length > 0 ? (
                    <div className="ep-tag-list">
                      {endpoint.tags.map((tag) => (
                        <Badge key={tag} tone="cyan">
                          #{tag}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="small muted">无标签</p>
                  )}
                </div>

                <div className="ep-drawer-section">
                  <div className="ep-section-head">
                    <span className="ep-drawer-section-title">自动标签</span>
                  </div>
                  <div className="ep-tag-list">
                    {autoTags.map((tag) => (
                      <Badge key={tag} tone="muted">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            )}


          </div>
        </div>
      </aside>
    </>
  );
}
