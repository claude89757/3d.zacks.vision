import type { ClipEntry } from "./types";

export type Availability = "loading" | "ready" | "missing" | "error";

export type StatusTone = "placeholder" | "astra" | "neutral" | "missing" | "error" | "loading";

export interface StatusCopy {
  tone: StatusTone;
  title: string;
  detail: string;
}

export function describeClip(
  clip: ClipEntry,
  availability: Availability,
  gltfMarkedPlaceholder: boolean,
): StatusCopy {
  switch (availability) {
    case "loading":
      return {
        tone: "loading",
        title: "正在加载",
        detail: "正在读取 glb 文件。",
      };
    case "missing":
      return {
        tone: "missing",
        title: "尚未完成",
        detail: `目录里有这个动作，但还没有 ${clip.glb}。放入该文件后即可查看，页面不会用其他模型顶上。`,
      };
    case "error":
      return {
        tone: "error",
        title: "无法读取",
        detail: "文件请求失败，或内容不是可解析的 glb。",
      };
    case "ready":
      return describeReady(clip, gltfMarkedPlaceholder);
    default:
      return assertAvailability(availability);
  }
}

function describeReady(clip: ClipEntry, gltfMarkedPlaceholder: boolean): StatusCopy {
  const placeholder = clip.placeholder || clip.source === "placeholder" || gltfMarkedPlaceholder;
  if (placeholder) {
    return {
      tone: "placeholder",
      title: "占位，非 Astra 重建",
      detail:
        "这是简化几何人体的示意动画，用来占位。它不是 Astra 三维重建，也不能代表该球员的真实击球。",
    };
  }
  if (clip.source === "astra") {
    return {
      tone: "astra",
      title: "Astra 三维动画",
      detail: "目录已把这个文件标为 Astra 三维动画。",
    };
  }
  return {
    tone: "neutral",
    title: "已加载模型",
    detail: "目录没有把这个文件标成占位或 Astra。",
  };
}

function assertAvailability(value: never): never {
  throw new Error(`未处理的加载状态: ${JSON.stringify(value)}`);
}
