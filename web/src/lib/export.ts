import type { Endpoint } from "../types";
import {
  endpointAddress,
  endpointUrl,
  primaryIp,
  scopeLabels,
  sourceLabels,
  statusLabels,
} from "./format";

export type ExportFormat = "json" | "csv" | "markdown";

const formatMeta: Record<ExportFormat, { extension: string; mime: string; label: string }> = {
  json: { extension: "json", mime: "application/json", label: "JSON" },
  csv: { extension: "csv", mime: "text/csv;charset=utf-8", label: "CSV" },
  markdown: { extension: "md", mime: "text/markdown;charset=utf-8", label: "Markdown" },
};

export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function markdownCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return text.replace(/\|/g, "\\|");
}

export function endpointRecords(endpoints: Endpoint[]) {
  return endpoints.map((endpoint) => ({
    id: endpoint.id,
    service: endpoint.service,
    container: endpoint.container,
    image: endpoint.image,
    stack: endpoint.stack ?? "",
    scope: scopeLabels[endpoint.scope],
    source: sourceLabels[endpoint.source],
    status: endpoint.hidden ? statusLabels.hidden : statusLabels[endpoint.status],
    ip: primaryIp(endpoint),
    port: endpoint.port,
    protocol: endpoint.protocol,
    containerPort: endpoint.containerPort ?? "",
    network: endpoint.network,
    address: endpointAddress(endpoint),
    url: endpointUrl(endpoint),
    tags: endpoint.tags.join(" "),
    hidden: endpoint.hidden,
    favorite: endpoint.favorite,
    updatedAt: endpoint.updatedAt,
  }));
}

export function exportEndpoints(
  format: ExportFormat,
  endpoints: Endpoint[],
  suffix: string,
): { filename: string; label: string } {
  const meta = formatMeta[format];
  const date = new Date().toISOString().slice(0, 10);
  const filename = `docklens-endpoints-${suffix}-${date}.${meta.extension}`;
  const records = endpointRecords(endpoints);

  if (format === "json") {
    downloadText(
      filename,
      JSON.stringify({ exportedAt: new Date().toISOString(), total: records.length, endpoints: records }, null, 2),
      meta.mime,
    );
    return { filename, label: meta.label };
  }

  if (format === "csv") {
    const columns = Object.keys(records[0] ?? {}) as Array<keyof (typeof records)[number]>;
    const lines = [
      columns.join(","),
      ...records.map((record) => columns.map((column) => csvCell(record[column])).join(",")),
    ];
    downloadText(filename, `\uFEFF${lines.join("\n")}`, meta.mime);
    return { filename, label: meta.label };
  }

  const lines = [
    "| 服务 | 地址 | 来源 | 状态 | 网络 |",
    "| --- | --- | --- | --- | --- |",
    ...records.map(
      (record) =>
        `| ${markdownCell(record.service)} | ${markdownCell(record.address)} | ${markdownCell(
          record.source,
        )} | ${markdownCell(record.status)} | ${markdownCell(record.network)} |`,
    ),
  ];
  downloadText(filename, lines.join("\n"), meta.mime);
  return { filename, label: meta.label };
}

export const exportFormatLabels: Record<ExportFormat, string> = {
  json: formatMeta.json.label,
  csv: formatMeta.csv.label,
  markdown: formatMeta.markdown.label,
};
