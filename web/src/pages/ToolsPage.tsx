import { useData } from "../data/DataProvider";
import { BatchCopyCenter } from "../components/tools/BatchCopyCenter";
import { FreePortFinder } from "../components/ports/FreePortFinder";
import { PortCheckPanel } from "../components/ports/PortCheckPanel";
import "../components/ports/ports.css";
import "../components/tools/tools.css";

export function ToolsPage() {
  const { snapshot, portCells, udpPorts } = useData();

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">工具</h1>
          <p className="page-subtitle">端口与复制工具</p>
        </div>
      </header>

      <div className="tools-grid">
        <PortCheckPanel endpoints={snapshot.endpoints} />
        <FreePortFinder
          endpoints={snapshot.endpoints}
          portCells={portCells}
          udpPorts={udpPorts}
        />
      </div>

      <BatchCopyCenter />
    </div>
  );
}
