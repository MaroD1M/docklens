import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, Menu, RefreshCw, Search } from "lucide-react";
import { useData } from "../../data/DataProvider";
import { dataStatusLabels } from "../../lib/format";

const pageNames: Record<string, string> = {
  "/": "总览",
  "/endpoints": "端点",
  "/ports": "端口",
  "/networks": "网络",
  "/topology": "拓扑",
  "/tools": "工具",
  "/settings": "设置",
};

interface TopBarProps {
  onMenu: () => void;
  navOpen: boolean;
  onActivity: () => void;
}

export function TopBar({ onMenu, navOpen, onActivity }: TopBarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const pageName = pageNames[location.pathname] ?? "总览";
  const { status, snapshot, scanning, lastUpdated, refresh, error } = useData();
  const [query, setQuery] = useState("");
  const shortcut =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent)
      ? "⌘K"
      : "Ctrl K";

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = query.trim();
    navigate(value ? `/endpoints?q=${encodeURIComponent(value)}` : "/endpoints");
  };

  const updatedLabel = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString("zh-CN", { hour12: false })
    : "—";

  return (
    <header className={`topbar ${scanning ? "is-scanning" : ""}`}>
      <div className="topbar-left">
        <button
          type="button"
          className="icon-btn mobile-menu"
          aria-label="打开导航"
          aria-expanded={navOpen}
          aria-controls="app-sidebar"
          onClick={onMenu}
        >
          <Menu size={18} />
        </button>
        <div className="breadcrumb">
          <span>DockLens</span>
          <ChevronRight size={13} />
          <strong>{pageName}</strong>
        </div>
        <button
          type="button"
          className="scan-status scan-status-button"
          aria-live="polite"
          aria-haspopup="dialog"
          title={status === "live" ? "查看运行活动" : error ?? "查看运行活动"}
          onClick={onActivity}
        >
          <span
            className={`status-dot ${
              status === "live" ? "status-running" : "status-stale"
            } ${status === "live" ? "status-pulse" : ""}`}
          />
          <span>{dataStatusLabels[status]}</span>
          <span className="scan-status-divider" />
          <span className="mono">
            {snapshot.containers.length} 容器 / {snapshot.endpoints.length} 端点
          </span>
        </button>
      </div>

      <form className="global-search" onSubmit={submit}>
        <Search size={16} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索容器、IP 或端口"
          aria-label="搜索容器、IP 或端口"
        />
        <kbd title="打开命令面板">{shortcut}</kbd>
      </form>

      <div className="topbar-right">
        <div className="refresh-meta">
          <span className="mono" title="最近一次成功刷新">
            {scanning ? "扫描中" : updatedLabel}
          </span>
          <button
            type="button"
            className={`icon-btn ${scanning ? "is-spinning" : ""}`}
            aria-label="立即刷新"
            title="立即刷新"
            onClick={() => void refresh()}
            disabled={scanning}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>
      <div className="scan-line" />
    </header>
  );
}
