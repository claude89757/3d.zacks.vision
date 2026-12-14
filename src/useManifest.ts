import { useEffect, useState } from "react";
import { loadManifest } from "./manifest";
import type { Manifest } from "./types";

export type ManifestState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; manifest: Manifest };

export function useManifest(): ManifestState {
  const [state, setState] = useState<ManifestState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    loadManifest(controller.signal).then(
      (manifest) => {
        if (!controller.signal.aborted) setState({ status: "ready", manifest });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : "无法读取目录";
        setState({ status: "error", message });
      },
    );
    return () => controller.abort();
  }, []);

  return state;
}
