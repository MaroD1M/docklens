import { useEffect, useRef } from "react";
import { Activity, CheckCircle2, Minus, Plus, RefreshCw, TriangleAlert, X } from "lucide-react";
import { useData } from "../../data/DataProvider";
import { dataStatusLabels } from "../../lib/format";
import { isTopOverlay, pushOverlay } from "../../lib/overlayStack";
import { lockBodyScroll } from "../../lib/scrollLock";
import type { RecentEvent } from "../../types";
import { Badge } from "../ui/Badge";

const eventIcons: Record<RecentEvent["type"], typeof Plus> = {
  added: Plus,
  removed: Minus,
  changed: RefreshCw,
  warning: TriangleAlert,
};

const warningTitles: Record<string, string> = {
  DOCKER_UNAVAILABLE: "Docker 不可用",
  SUBNET_OVERLAP: "子网重叠",
  PORT_CONFLICT: "端口冲突",
  INSPECT_FAILED: "容器检查失败",
};

interface ActivityDrawerProps {
  onClose: () => void;
}

export function ActivityDrawer({ onClose }: ActivityDrawerProps) {
  const { status, error, overview, snapshot, scanning, lastUpdated, refresh } = useData();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const releaseOverlay = pushOverlay("activity-drawer");
    const releaseScroll = lockBodyScroll();
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopOverlay("activity-drawer")) return;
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
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      releaseOverlay();
      releaseScroll();
      previousFocus?.focus();
    };
  }, [onClose]);

  const alerts = [...overview.warnings];
  if ((status === "stale" || status === "offline") && error) {
    alerts.unshift({
      type: "CONNECTION",
      severity: "danger",
      title: dataStatusLabels[status],
      message: error,
    });
  }

  const updated = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString("zh-CN", { hour12: false })
    : "—";

  return (
    <>
      <div className="drawer-scrim" aria-hidden="true" onClick={onClose} />
      <aside
        ref={drawerRef}
        className="drawer activity-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="activity-title"
      >
        <div className="drawer-head">
          <div>
            <div className="ep-drawer-eyebrow">运行状态</div>
            <h2 className="ep-drawer-title" id="activity-title">
              活动与告警
            </h2>
            <p className="ep-drawer-sub">
              {dataStatusLabels[status]} · 最近更新 {updated}
            </p>
          </div>
          <div className="activity-head-actions">
            <button
              type="button"
              className={`icon-btn ${scanning ? "is-spinning" : ""}`}
              aria-label="立即刷新"
              title="立即刷新"
              disabled={scanning}
              onClick={() => void refresh()}
            >
              <RefreshCw size={15} />
            </button>
            <button
              ref={closeRef}
              type="button"
              className="icon-btn"
              aria-label="关闭活动"
              title="关闭"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="drawer-body activity-body">
          <section className="activity-section">
            <div className="activity-section-head">
              <span>告警</span>
              <Badge tone={alerts.length ? "amber" : "green"} dot>
                {alerts.length ? `${alerts.length} 项` : "正常"}
              </Badge>
            </div>
            {alerts.length > 0 ? (
              <ul className="activity-alert-list">
                {alerts.map((alert, index) => (
                  <li
                    key={`${alert.type}-${index}`}
                    className={`activity-alert is-${alert.severity}`}
                    title={alert.detail ?? alert.message}
                  >
                    <TriangleAlert size={15} aria-hidden="true" />
                    <div>
                      <strong>{alert.title ?? warningTitles[alert.type] ?? "运行告警"}</strong>
                      <span>{alert.message}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="activity-empty">
                <CheckCircle2 size={14} /> 无告警
              </p>
            )}
          </section>

          <section className="activity-section">
            <div className="activity-section-head">
              <span>最近变化</span>
              <span className="mono">{overview.recent.length}</span>
            </div>
            {overview.recent.length > 0 ? (
              <ol className="activity-event-list">
                {overview.recent.map((event) => {
                  const Icon = eventIcons[event.type];
                  return (
                    <li key={event.id} className={`activity-event is-${event.type}`}>
                      <span className="activity-event-icon" aria-hidden="true">
                        <Icon size={13} />
                      </span>
                      <div>
                        <strong>{event.title}</strong>
                        <span>{event.detail}</span>
                      </div>
                      <time className="mono">{event.at}</time>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="activity-empty">暂无变化</p>
            )}
          </section>

          <div className="activity-meta">
            <span>
              <Activity size={13} /> {snapshot.containers.length} 容器
            </span>
            <span>{snapshot.endpoints.length} 端点</span>
            <span>{overview.counts.networks} 网络</span>
            {snapshot.host.dockerVersion && <span>Docker {snapshot.host.dockerVersion}</span>}
          </div>
        </div>
      </aside>
    </>
  );
}
