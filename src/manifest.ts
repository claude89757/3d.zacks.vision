import type { Manifest } from "./types";

export async function loadManifest(signal: AbortSignal): Promise<Manifest> {
  const response = await fetch("/models/manifest.json", { signal });
  if (!response.ok) {
    throw new Error(`无法读取目录（HTTP ${response.status}）`);
  }
  const data: unknown = await response.json();
  if (!isManifest(data)) {
    throw new Error("目录格式不正确");
  }
  return data;
}

function isManifest(value: unknown): value is Manifest {
  if (!value || typeof value !== "object") return false;
  const record = value as { clips?: unknown; rankingDate?: unknown };
  return typeof record.rankingDate === "string" && Array.isArray(record.clips);
}
