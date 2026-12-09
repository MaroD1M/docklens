import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CornerDownLeft, RefreshCw, Search } from "lucide-react";
import { useData, useEndpoints, useNetworks } from "../../data/DataProvider";
import { isTopOverlay, pushOverlay } from "../../lib/overlayStack";
import { lockBodyScroll } from "../../lib/scrollLock";
import { classNames, endpointAddress, endpointStatusLabel } from "../../lib/format";
import type { Endpoint } from "../../types";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  group: "页面" | "操作" | "端点";
  run: () => void;
}

const pages: Array<{ label: string; path: string; hint: string }> = [
  { label: "总览", path: "/", hint: "容器、网络与访问地址" },
  { label: "端点", path: "/endpoints", hint: "全部端口端点" },
  { label: "端口", path: "/ports", hint: "占用、冲突与空闲范围" },
  { label: "网络", path: "/networks", hint: "子网、地址池与重叠检测" },
  { label: "拓扑", path: "/topology", hint: "网络归属关系" },
  { label: "工具", path: "/tools", hint: "端口与复制工具" },
  { label: "设置", path: "/settings", hint: "本地偏好与运行状态" },
];

function endpointItem(endpoint: Endpoint, run: () => void): PaletteItem {
  return {
    id: `endpoint:${endpoint.id}`,
    label: endpoint.service,
    hint: `${endpointAddress(endpoint)} · ${endpointStatusLabel(endpoint)}`,
    group: "端点",
    run,
  };
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const endpoints = useEndpoints();
  const networks = useNetworks();
  const { refresh } = useData();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const paletteRef = useRef<HTMLDivElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    const releaseOverlay = pushOverlay("command-palette");
    const releaseScroll = lockBodyScroll();
    setQuery("");
    setIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopOverlay("command-palette")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const root = paletteRef.current;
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
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKeyDown);
      releaseOverlay();
      releaseScroll();
      previousFocus.current?.focus();
    };
  }, [open, onClose]);

  const items = useMemo<PaletteItem[]>(() => {
    const keyword = query.trim().toLowerCase();
    const pageItems: PaletteItem[] = pages.map((page) => ({
      id: `page:${page.path}`,
      label: page.label,
      hint: page.hint,
      group: "页面",
      run: () => navigate(page.path),
    }));
    const actionItems: PaletteItem[] = [
      {
        id: "action:refresh",
        label: "立即刷新数据",
        hint: "触发一次 Docker 扫描",
        group: "操作",
        run: () => void refresh(),
      },
      {
        id: "action:networks",
        label: `查看网络（${networks.length}）`,
        hint: "跳转到网络页",
        group: "操作",
        run: () => navigate("/networks"),
      },
    ];
    const endpointItems = endpoints
      .filter((endpoint) => {
        if (endpoint.hidden) return false;
        if (!keyword) return true;
        const haystack = [
          endpoint.service,
          endpointAddress(endpoint),
          endpointStatusLabel(endpoint),
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(keyword);
      })
      .slice(0, 60)
      .map((endpoint) =>
        endpointItem(endpoint, () =>
          navigate(`/endpoints?q=${encodeURIComponent(endpoint.service)}`),
        ),
      );
    const all = [...pageItems, ...actionItems, ...endpointItems];
    if (!keyword) return all.slice(0, 12);
    const score = (item: PaletteItem): number => {
      const label = item.label.toLowerCase();
      if (label === keyword) return 0;
      if (label.startsWith(keyword)) return 1;
      if (label.includes(keyword)) return 2;
      return 3;
    };
    return all
      .filter((item) => `${item.label} ${item.hint ?? ""}`.toLowerCase().includes(keyword))
      .sort((a, b) => score(a) - score(b))
      .slice(0, 20);
  }, [query, endpoints, networks.length, navigate, refresh]);

  useEffect(() => {
    if (!open) return;
    const active = paletteRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    active?.scrollIntoView({ block: "nearest" });
  }, [index, items.length, open]);

  if (!open) return null;

  const runItem = (item: PaletteItem | undefined) => {
    if (!item) return;
    item.run();
    onClose();
  };

  return (
    <div className="cmdk-backdrop" onMouseDown={onClose}>
      <div
        ref={paletteRef}
        className="cmdk"
        role="dialog"
        aria-modal="true"
        aria-label="命令面板"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="cmdk-input-row">
          <Search size={16} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                if (items.length === 0) return;
                setIndex((current) => Math.min(current + 1, items.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setIndex((current) => Math.max(current - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                runItem(items[index]);
              }
            }}
            placeholder="跳转页面、搜索端点或执行操作"
            role="combobox"
            aria-label="命令面板搜索"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="cmdk-list"
            aria-activedescendant={items[index] ? `cmdk-${items[index].id}` : undefined}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk-list" id="cmdk-list" role="listbox" aria-label="命令">
          {items.length === 0 && (
            <div className="cmdk-empty" role="option" aria-disabled="true">
              没有匹配结果
            </div>
          )}
          {items.map((item, itemIndex) => (
            <div
              key={item.id}
              id={`cmdk-${item.id}`}
              role="option"
              aria-selected={itemIndex === index}
              className={classNames("cmdk-item", itemIndex === index && "is-active")}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setIndex(itemIndex)}
              onClick={() => runItem(item)}
            >
              <span className="cmdk-item-main">
                <strong>{item.label}</strong>
                {item.hint && <span>{item.hint}</span>}
              </span>
              <span className="cmdk-item-group">
                {item.group === "操作" ? <RefreshCw size={12} /> : null}
                {item.group}
              </span>
              {itemIndex === index && <CornerDownLeft size={13} className="cmdk-enter" />}
            </div>
          ))}
        </div>
        <div className="cmdk-foot">
          <span>↑↓ 选择</span>
          <span>↵ 执行</span>
          <span>Esc 关闭</span>
        </div>
      </div>
    </div>
  );
}
