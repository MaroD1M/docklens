import { useRef, useState } from "react";
import { ArrowLeft, Download } from "lucide-react";
import { useData, useNetworks } from "../data/DataProvider";
import { useToast } from "../components/ui/Toast";
import { downloadText } from "../lib/export";
import { CopyButton } from "../components/ui/CopyButton";
import { EmptyState } from "../components/ui/EmptyState";
import { SectionHeader } from "../components/ui/SectionHeader";
import { NetworkWarning } from "../components/networks/NetworkWarning";
import { NetworkCard } from "../components/networks/NetworkCard";
import { NetworkDetail } from "../components/networks/NetworkDetail";
import { SubnetOverlap } from "../components/networks/SubnetOverlap";
import { uniqueSubnets } from "../components/networks/networkUtils";
import "../components/networks/networks.css";

const STACKED_LAYOUT = "(max-width: 1099px)";

function scrollBehavior(): ScrollBehavior {
  const reduced =
    document.documentElement.dataset.motion === "off" ||
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  return reduced ? "auto" : "smooth";
}

export function NetworksPage() {
  const { push } = useToast();
  const { refresh } = useData();
  const networks = useNetworks();
  const detailRailRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const [selectedId, setSelectedId] = useState(networks[0]?.id ?? "");
  const selected = networks.find((network) => network.id === selectedId) ?? networks[0];
  const allCidrs = uniqueSubnets(networks);

  const selectNetwork = (id: string) => {
    setSelectedId(id);
    const rail = detailRailRef.current;
    if (!rail) return;
    rail.scrollTop = 0;
    if (window.matchMedia(STACKED_LAYOUT).matches) {
      requestAnimationFrame(() =>
        rail.scrollIntoView({ behavior: scrollBehavior(), block: "start" }),
      );
    }
  };

  const exportNetworks = () => {
    const date = new Date().toISOString().slice(0, 10);
    const filename = `docklens-networks-${date}.json`;
    const payload = {
      exportedAt: new Date().toISOString(),
      networks,
    };
    downloadText(filename, JSON.stringify(payload, null, 2), "application/json");
    push(`已导出 ${filename}`);
  };

  if (!selected) {
    return (
      <div className="page">
        <header className="page-head">
          <div>
            <h1 className="page-title">网络</h1>
            <p className="page-subtitle">子网、地址池与重叠检测</p>
          </div>
        </header>
        <EmptyState
          title="暂无网络"
          description="未读取到 Docker 网络。"
          action={
            <button type="button" className="btn btn-sm" onClick={() => void refresh()}>
              重新扫描
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">网络</h1>
          <p className="page-subtitle">子网、地址池与重叠检测</p>
        </div>
        <div className="page-actions">
          <CopyButton
            value={allCidrs.join("\n")}
            label="复制全部 CIDR"
            variant="solid"
            title="复制全部 CIDR"
            toast={`已复制 ${allCidrs.length} 个 CIDR`}
          />
          <button type="button" className="btn" onClick={exportNetworks}>
            <Download size={15} />
            导出
          </button>
        </div>
      </header>

      <NetworkWarning networks={networks} />

      <div className="net-workspace">
        <section className="net-list-pane" aria-label="网络列表" ref={listRef}>
          <SectionHeader
            title="Docker 网络"
            action={<span className="net-section-count">{networks.length} 个网络</span>}
          />
          <div className="net-card-grid">
            {networks.map((network) => (
              <NetworkCard
                key={network.id}
                network={network}
                selected={network.id === selected.id}
                onSelect={() => selectNetwork(network.id)}
              />
            ))}
          </div>
        </section>

        <aside className="net-detail-rail" aria-label="网络详情" ref={detailRailRef}>
          <button
            type="button"
            className="btn btn-sm net-detail-back"
            onClick={() =>
              listRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" })
            }
          >
            <ArrowLeft size={14} /> 返回网络列表
          </button>
          <NetworkDetail network={selected} />
          <SubnetOverlap networks={networks} selected={selected} />
        </aside>
      </div>
    </div>
  );
}
