import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { DataProvider } from "./data/DataProvider";
import "./styles/global.css";

let hasLocalSettings = false;
try {
  const raw = window.localStorage.getItem("docklens.settings.v1");
  if (raw) {
    const stored = JSON.parse(raw) as { animations?: boolean; density?: string };
    const usable =
      typeof stored.animations === "boolean" ||
      stored.density === "compact" ||
      stored.density === "comfortable";
    if (usable) {
      hasLocalSettings = true;
      document.documentElement.dataset.motion = stored.animations === false ? "off" : "on";
      document.documentElement.dataset.density = stored.density === "compact" ? "compact" : "comfortable";
    }
  }
} catch {
  document.documentElement.dataset.motion = "on";
  document.documentElement.dataset.density = "comfortable";
}

async function applyServerSettings(): Promise<void> {
  try {
    const response = await fetch("/api/v1/settings", { headers: { Accept: "application/json" } });
    if (!response.ok) return;
    const data = (await response.json()) as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    const root = document.documentElement;
    if (typeof data.animations === "boolean") root.dataset.motion = data.animations ? "on" : "off";
    if (data.density === "compact" || data.density === "comfortable") {
      root.dataset.density = data.density;
    }
  } catch {
    return;
  }
}

if (!hasLocalSettings) {
  void applyServerSettings();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DataProvider>
      <App />
    </DataProvider>
  </StrictMode>,
);
