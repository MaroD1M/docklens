import { BatchCopyCenter } from "../components/tools/BatchCopyCenter";
import { FreePortFinder } from "../components/ports/FreePortFinder";
import { PortCheckPanel } from "../components/ports/PortCheckPanel";
import "../components/ports/ports.css";
import "../components/tools/tools.css";

export function ToolsPage() {
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">工具</h1>
        </div>
      </header>

      <div className="tools-grid">
        <PortCheckPanel />
        <FreePortFinder />
      </div>

      <BatchCopyCenter />
    </div>
  );
}
