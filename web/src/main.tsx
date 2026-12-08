import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { DataProvider } from "./data/DataProvider";
import "./styles/global.css";

try {
  const raw = window.localStorage.getItem("docklens.settings.v1");
  if (raw) {
    const stored = JSON.parse(raw) as { theme?: string; animations?: boolean; density?: string };
    if (stored.theme === "light") document.documentElement.dataset.theme = "light";
    document.documentElement.dataset.motion = stored.animations === false ? "off" : "on";
    document.documentElement.dataset.density = stored.density === "compact" ? "compact" : "comfortable";
  }
} catch {
  document.documentElement.dataset.theme = "dark";
}

async function applyServerSettings(): Promise<void> {
  try {
    const response = await fetch("/api/v1/settings", { headers: { Accept: "application/json" } });
    if (!response.ok) return;
    const data = (await response.json()) as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    const root = document.documentElement;
    if (data.theme === "light" || data.theme === "dark") root.dataset.theme = data.theme;
    if (typeof data.animations === "boolean") root.dataset.motion = data.animations ? "on" : "off";
    if (data.density === "compact" || data.density === "comfortable") {
      root.dataset.density = data.density;
    }
  } catch {
    return;
  }
}

void applyServerSettings();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DataProvider>
      <App />
    </DataProvider>
  </StrictMode>,
);
