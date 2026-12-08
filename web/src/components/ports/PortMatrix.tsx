import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Endpoint, PortCell } from "../../types";
import { Badge } from "../ui/Badge";
import { CopyButton } from "../ui/CopyButton";
import {
  buildPortSlots,
  portStateLabels,
  type PortProtocol,
  type PortSlot,
  type PortState,
} from "./portUtils";

interface PortMatrixProps {
  endpoints: Endpoint[];
  portCells: PortCell[];
  udpPorts: PortCell[];
  protocol: PortProtocol;
  start: number;
  end: number;
  focusPort?: number | null;
  onManualSelect?: () => void;
}

const stateTone: Record<PortState, "cyan" | "red" | "muted" | "amber" | "green" | "violet"> = {
  used: "cyan",
  conflict: "red",
  hidden: "muted",
  inferred: "amber",
  reserved: "violet",
  free: "green",
};

const legendStates: PortState[] = ["used", "conflict", "hidden", "inferred", "reserved", "free"];

const COLUMNS = 16;
const PAGE_ROWS = 4;

export function PortMatrix({
  endpoints,
  portCells,
  udpPorts,
  protocol,
  start,
  end,
  focusPort,
  onManualSelect,
}: PortMatrixProps) {
  const navigate = useNavigate();
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<PortSlot | null>(null);
  const [selected, setSelected] = useState<PortSlot | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const slots = useMemo(
    () => buildPortSlots(protocol, start, end, endpoints, portCells, udpPorts),
    [protocol, start, end, endpoints, portCells, udpPorts],
  );
  const conflictCount = slots.filter((slot) => slot.state === "conflict").length;

  useEffect(() => {
    setHovered(null);
    setSelected((current) => {
      if (focusPort != null) {
        const focused = slots.find((slot) => slot.port === focusPort);
        if (focused) return focused;
      }
      if (current) {
        const same = slots.find((slot) => slot.port === current.port);
        if (same) return same;
      }
      return slots.find((slot) => slot.state !== "free") ?? null;
    });
  }, [slots, focusPort]);

  useEffect(() => {
    if (slots.length === 0) {
      setActiveIndex(0);
      return;
    }
    const port = focusPort ?? selected?.port;
    const index = port != null ? slots.findIndex((slot) => slot.port === port) : -1;
    setActiveIndex(index >= 0 ? index : 0);
  }, [slots, focusPort, selected?.port]);

  const active = hovered ?? selected;

  const focusCell = (index: number) => {
    if (slots.length === 0) return;
    const next = Math.max(0, Math.min(index, slots.length - 1));
    setActiveIndex(next);
    const buttons = gridRef.current?.querySelectorAll<HTMLButtonElement>("[data-port-index]");
    buttons?.[next]?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const lastIndex = slots.length - 1;
    const rowStart = Math.floor(index / COLUMNS) * COLUMNS;
    const rowEnd = Math.min(rowStart + COLUMNS - 1, lastIndex);
    let next: number;
    switch (event.key) {
      case "ArrowLeft":
        next = Math.max(rowStart, index - 1);
        break;
      case "ArrowRight":
        next = Math.min(rowEnd, index + 1);
        break;
      case "ArrowUp":
        next = index - COLUMNS;
        break;
      case "ArrowDown":
        next = index + COLUMNS;
        break;
      case "Home":
        next = rowStart;
        break;
      case "End":
        next = rowEnd;
        break;
      case "PageUp":
        next = index - COLUMNS * PAGE_ROWS;
        break;
      case "PageDown":
        next = index + COLUMNS * PAGE_ROWS;
        break;
      default:
        return;
    }
    event.preventDefault();
    focusCell(next);
  };

  const handleClick = (slot: PortSlot) => {
    setSelected(slot);
    onManualSelect?.();
    if (slot.state !== "free") {
      navigate(`/endpoints?q=${encodeURIComponent(`:${slot.port} proto:${slot.protocol}`)}`);
    }
  };

  return (
    <div className="ports-matrix-wrap">
      <div className="ports-matrix-top">
        <div className="ports-scale">
          {start}–{end}
          <span>
            · 共 {slots.length} 个端口 · 16 列
            {conflictCount > 0 ? ` · ${conflictCount} 处冲突` : ""}
          </span>
        </div>
        <div className="ports-legend" aria-label="端口状态图例">
          {legendStates.map((state) => (
            <span key={state} className="ports-legend-item">
              <i className={`ports-swatch is-${state}`} aria-hidden="true" />
              {portStateLabels[state]}
            </span>
          ))}
        </div>
      </div>

      <div
        ref={gridRef}
        className="ports-matrix"
        role="group"
        aria-label={`${start} 到 ${end} 的 ${protocol.toUpperCase()} 端口矩阵。使用方向键移动，Home/End 移到行首行尾，PageUp/PageDown 翻页，回车或空格选择。`}
      >
        {slots.map((slot, index) => {
          const serviceText = slot.services.length ? slot.services.join(" / ") : "空闲";
          const label = `${slot.port}/${slot.protocol} · ${portStateLabels[slot.state]} · ${serviceText}`;
          return (
            <button
              key={slot.port}
              type="button"
              className={`ports-cell is-${slot.state} ${selected?.port === slot.port ? "is-selected" : ""}`}
              title={label}
              aria-label={label}
              aria-pressed={selected?.port === slot.port}
              data-port-index={index}
              tabIndex={index === activeIndex ? 0 : -1}
              onMouseEnter={() => setHovered(slot)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => {
                setHovered(slot);
                setActiveIndex(index);
              }}
              onBlur={() => setHovered(null)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              onClick={() => handleClick(slot)}
            >
              <span>{slot.port}</span>
            </button>
          );
        })}
      </div>

      <div className={`ports-info ${active ? "" : "is-empty"}`} aria-live="polite">
        {active ? (
          <>
            <div className="ports-info-head">
              <div>
                <div className="ports-info-port mono">
                  {active.port}
                  <span>/{active.protocol}</span>
                </div>
                <div className="ports-info-service">
                  {active.services.length ? active.services.join(" / ") : "空闲"}
                </div>
              </div>
              <Badge tone={stateTone[active.state]} dot>
                {portStateLabels[active.state]}
              </Badge>
            </div>
            <div className="ports-info-meta">
              <span>{active.protocol.toUpperCase()}</span>
              {active.endpoints.length > 0 && <span>{active.endpoints.length} 端点</span>}
            </div>
            <div className="ports-info-actions">
              <CopyButton
                value={`${active.port}/${active.protocol}`}
                label="复制端口"
                variant="chip"
                toast={`已复制 ${active.port}/${active.protocol}`}
              />
              {active.endpoints[0] && (
                <CopyButton
                  value={active.endpoints[0].service}
                  label="复制服务名"
                  variant="chip"
                  toast={`已复制 ${active.endpoints[0].service}`}
                />
              )}
            </div>
          </>
        ) : (
          <span>悬停查看端口详情。</span>
        )}
      </div>
    </div>
  );
}
