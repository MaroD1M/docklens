import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import {
  Activity,
  Boxes,
  Cable,
  LayoutDashboard,
  Network,
  Settings,
  Share2,
  Wrench,
  X,
} from "lucide-react";
import type { PageKey } from "../../types";
import { useData, useEndpoints, useHostInfo, useNetworks } from "../../data/DataProvider";
import { dataStatusLabels } from "../../lib/format";
import { isTopOverlay, pushOverlay } from "../../lib/overlayStack";
import { lockBodyScroll } from "../../lib/scrollLock";

const navItems: { key: PageKey; to: string; label: string; icon: typeof LayoutDashboard }[] = [
  { key: "overview", to: "/", label: "总览", icon: LayoutDashboard },
  { key: "endpoints", to: "/endpoints", label: "端点", icon: Cable },
  { key: "ports", to: "/ports", label: "端口", icon: Activity },
  { key: "networks", to: "/networks", label: "网络", icon: Network },
  { key: "topology", to: "/topology", label: "拓扑", icon: Share2 },
  { key: "tools", to: "/tools", label: "工具", icon: Wrench },
  { key: "settings", to: "/settings", label: "设置", icon: Settings },
];

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export function Sidebar({ open, onClose }: SidebarProps) {
  const host = useHostInfo();
  const { status } = useData();
  const endpoints = useEndpoints();
  const networks = useNetworks();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const connected = status === "live" || status === "degraded" || status === "stale";
  const statusTone = status === "live" ? "is-live" : status === "offline" ? "is-mock" : "is-warn";
  const hints: Partial<Record<PageKey, string>> = {
    endpoints: String(endpoints.length),
    networks: String(networks.length),
  };

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const releaseOverlay = pushOverlay("mobile-sidebar");
    const releaseScroll = lockBodyScroll();
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopOverlay("mobile-sidebar")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const root = sidebarRef.current;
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
      previous?.focus();
    };
  }, [open, onClose]);

  return (
    <>
      <aside
        ref={sidebarRef}
        id="app-sidebar"
        className={`sidebar ${open ? "is-open" : ""}`}
        aria-label="主导航"
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
      >
        <div className="brand">
          <div className="brand-mark">
            <Boxes size={20} />
            <span className="brand-orbit" />
          </div>
          <div className="brand-copy">
            <strong>DOCKLENS</strong>
            <span>Docker 网络与端口</span>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn sidebar-close"
            aria-label="关闭导航"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="host-chip">
          <span className={`host-pulse ${statusTone}`} />
          <div>
            <strong>{host.name}</strong>
            <span>
              {status === "degraded"
                ? "Docker 不可用"
                : connected
                  ? host.dockerVersion
                    ? `Docker ${host.dockerVersion}`
                    : host.ip || "只读模式"
                  : "演示数据"}
            </span>
          </div>
          <span className={`host-tag ${statusTone}`}>{dataStatusLabels[status]}</span>
        </div>

        <nav className="nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.key}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) => `nav-item ${isActive ? "is-active" : ""}`}
                onClick={onClose}
              >
                <Icon size={17} />
                <span>{item.label}</span>
                {hints[item.key] && <em>{hints[item.key]}</em>}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className={`scan-orb ${status === "live" ? "" : "is-idle"}`}>
            <span className="scan-orb-ring" />
            <span className="scan-orb-core" />
          </div>
          <div>
            <strong>扫描引擎</strong>
            <span>{status === "live" ? "30 秒间隔" : dataStatusLabels[status]}</span>
          </div>
        </div>
      </aside>
      {open && <button type="button" className="sidebar-scrim" aria-label="关闭导航" onClick={onClose} />}
    </>
  );
}
