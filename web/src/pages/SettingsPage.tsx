import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Download,
  ExternalLink,
  FolderOpen,
  Save,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "../components/ui/Badge";
import { CopyButton } from "../components/ui/CopyButton";
import { HoloCard } from "../components/ui/HoloCard";
import { SectionHeader } from "../components/ui/SectionHeader";
import { useToast } from "../components/ui/Toast";
import { downloadText } from "../lib/export";
import packageJson from "../../package.json";
import "../components/settings/settings.css";

type TableDensity = "comfortable" | "compact";

interface RuntimeInfo {
  version: string;
  docker: string;
  api: string;
  uptime: string;
  containers: string;
}

interface Settings {
  animations: boolean;
  density: TableDensity;
}

const STORAGE_KEY = "docklens.settings.v1";

const defaultSettings: Settings = {
  animations: true,
  density: "comfortable",
};

function normalizeSettings(data: Record<string, unknown>): Settings {
  return {
    animations: data.animations !== false,
    density: data.density === "compact" ? "compact" : "comfortable",
  };
}

function hasUsableLocalSettings(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw) as Record<string, unknown>;
    return (
      typeof data.animations === "boolean" ||
      data.density === "compact" ||
      data.density === "comfortable"
    );
  } catch {
    return false;
  }
}

function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSettings;
    return normalizeSettings(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return defaultSettings;
  }
}

interface ToggleRowProps {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  note?: string;
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
  disabled = false,
  note,
}: ToggleRowProps) {
  return (
    <div className={`settings-row ${disabled ? "is-disabled" : ""}`}>
      <div className="settings-row-copy">
        <strong>{title}</strong>
        {description && <span>{description}</span>}
        {note && <em>{note}</em>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        className={`settings-switch ${checked ? "is-on" : ""}`}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="settings-switch-knob" />
      </button>
    </div>
  );
}

interface SecurityRowProps {
  title: string;
  description: string;
  badge: string;
  tone?: "green" | "amber" | "red" | "muted" | "cyan" | "blue" | "violet";
}

function SecurityRow({ title, description, badge, tone = "green" }: SecurityRowProps) {
  return (
    <div
      className="settings-security-row"
      title={description}
      role="group"
      aria-label={`${title}：${description}`}
    >
      <strong>{title}</strong>
      <Badge tone={tone} dot>
        {badge}
      </Badge>
    </div>
  );
}

interface AboutItemProps {
  label: string;
  value: ReactNode;
}

function AboutItem({ label, value }: AboutItemProps) {
  return (
    <div className="settings-about-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function SettingsPage() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [saved, setSaved] = useState<Settings>(loadSettings);
  const [runtime, setRuntime] = useState<RuntimeInfo>({
    version: packageJson.version,
    docker: "—",
    api: "—",
    uptime: "—",
    containers: "—",
  });
  const { push } = useToast();
  const touched = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [statusResponse, overviewResponse] = await Promise.all([
          fetch("/api/v1/status"),
          fetch("/api/v1/overview"),
        ]);
        if (!statusResponse.ok || !overviewResponse.ok) return;
        const status = await statusResponse.json();
        const overview = await overviewResponse.json();
        if (cancelled) return;
        setRuntime({
          version: status.version || packageJson.version,
          docker: overview.host?.dockerVersion || "—",
          api: overview.host?.apiVersion ? `v${overview.host.apiVersion}` : "—",
          uptime: status.uptime || "—",
          containers: overview.counts?.containers != null ? String(overview.counts.containers) : "—",
        });
      } catch {
        return;
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (hasUsableLocalSettings()) return;
    const load = async () => {
      try {
        const response = await fetch("/api/v1/settings", { headers: { Accept: "application/json" } });
        if (!response.ok) return;
        const data = (await response.json()) as Record<string, unknown> | null;
        if (cancelled || touched.current || !data || typeof data !== "object" || Array.isArray(data)) return;
        const base = loadSettings();
        const hasAnimations = "animations" in data;
        const hasDensity = "density" in data;
        if (!hasAnimations && !hasDensity) return;
        const next: Settings = {
          animations: hasAnimations ? data.animations !== false : base.animations,
          density: hasDensity ? (data.density === "compact" ? "compact" : "comfortable") : base.density,
        };
        setSettings(next);
        setSaved(next);
      } catch {
        return;
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.motion = settings.animations ? "on" : "off";
    root.dataset.density = settings.density;
  }, [settings.animations, settings.density]);

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    touched.current = true;
    setSettings((current) => ({ ...current, [key]: value }));
  }

  const handleSave = async () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      push("无法写入本地存储，请检查浏览器权限", "warning");
      return;
    }
    setSaved(settings);
    try {
      const response = await fetch("/api/v1/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      if (!response.ok) throw new Error("save failed");
      push("设置已保存");
    } catch {
      push("已保存到本机，服务端未同步", "warning");
    }
  };

  const handleExport = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: packageJson.version,
      settings,
    };
    downloadText("docklens-settings.json", JSON.stringify(payload, null, 2), "application/json");
    push("设置已导出");
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1 className="page-title">设置</h1>
          <p className="page-subtitle">本地偏好与运行状态</p>
        </div>
        <div className="page-actions">
          {dirty && (
            <span className="settings-dirty" role="status" aria-live="polite">
              有未保存的更改
            </span>
          )}
          <button type="button" className="btn btn-primary" onClick={handleSave}>
            <Save size={14} />
            保存设置
          </button>
        </div>
      </header>

      <div className="settings-grid">
        <HoloCard className="settings-section">
          <SectionHeader title="显示与动效" />

          <ToggleRow
            title="界面动效"
            checked={settings.animations}
            onChange={(value) => update("animations", value)}
          />

          <div className="settings-subblock">
            <div className="settings-label">表格密度</div>
            <div className="settings-inline">
              <div className="segmented" role="group" aria-label="表格密度">
                {(
                  [
                    ["comfortable", "舒适"],
                    ["compact", "紧凑"],
                  ] as Array<[TableDensity, string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={settings.density === value ? "is-active" : ""}
                    aria-pressed={settings.density === value}
                    onClick={() => update("density", value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span
                className={`settings-density-preview is-${settings.density}`}
                aria-hidden="true"
              >
                <i />
                <i />
                <i />
              </span>
            </div>
          </div>
        </HoloCard>

        <HoloCard className="settings-section">
          <SectionHeader title="安全" />

          <div className="settings-security-list">
            <SecurityRow title="只读模式" description="Docker 请求仅允许 GET" badge="已启用" />
            <SecurityRow
              title="Docker socket"
              description="只读方式挂载"
              badge="只读"
            />
            <SecurityRow title="遥测" description="不发送使用数据" badge="未启用" />
            <SecurityRow
              title="认证"
              description="未内置登录，仅限可信局域网"
              badge="未启用"
              tone="amber"
            />
          </div>
        </HoloCard>

        <HoloCard className="settings-section">
          <SectionHeader title="数据" />

          <div className="settings-action-list">
            <div className="settings-action-row">
              <strong>导出设置 JSON</strong>
              <button type="button" className="btn" onClick={handleExport}>
                <Download size={14} />
                导出
              </button>
            </div>
            <div className="settings-action-row">
              <strong>数据目录</strong>
              <div className="settings-dir">
                <FolderOpen size={13} />
                <code className="mono">/data</code>
                <CopyButton value="/data" label="复制" variant="chip" toast="已复制 /data" />
              </div>
            </div>
          </div>
        </HoloCard>

        <HoloCard className="settings-section">
          <SectionHeader title="关于" />

          <div className="settings-about-grid">
            <AboutItem label="版本" value={runtime.version} />
            <AboutItem label="Docker" value={runtime.docker} />
            <AboutItem label="API" value={runtime.api} />
            <AboutItem label="运行时长" value={runtime.uptime} />
            <AboutItem label="容器" value={runtime.containers} />
          </div>

          <div className="settings-about-foot">
            <ShieldCheck size={14} />
            <span>本地运行</span>
            <a
              className="settings-about-source"
              href="https://github.com/MaroD1M/docklens"
              target="_blank"
              rel="noreferrer"
            >
              源代码 <ExternalLink size={11} />
            </a>
          </div>
        </HoloCard>
      </div>
    </div>
  );
}
