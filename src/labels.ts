import { assertNever } from "./assertNever";
import type { ClipEntry, Gender, ModelSource, Stroke } from "./types";

export function genderLabel(gender: Gender): string {
  switch (gender) {
    case "men":
      return "男子";
    case "women":
      return "女子";
    default:
      return assertNever(gender);
  }
}

export function divisionLabel(gender: Gender): string {
  switch (gender) {
    case "men":
      return "男单";
    case "women":
      return "女单";
    default:
      return assertNever(gender);
  }
}

export function strokeLabel(stroke: Stroke): string {
  switch (stroke) {
    case "forehand":
      return "正手";
    case "backhand":
      return "反手";
    case "serve":
      return "发球";
    default:
      return assertNever(stroke);
  }
}

export function sourceLabel(source: ModelSource, placeholder: boolean): string {
  if (placeholder) return "占位，非 Astra 重建";
  switch (source) {
    case "placeholder":
      return "占位，非 Astra 重建";
    case "astra":
      return "Astra";
    case "unspecified":
      return "未标注";
    default:
      return assertNever(source);
  }
}

export function formatRankingDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[1]}年${Number(match[2])}月${Number(match[3])}日`;
}

export function isStroke(value: string | undefined): value is Stroke {
  return value === "forehand" || value === "backhand" || value === "serve";
}

export function isGender(value: string | undefined): value is Gender {
  return value === "men" || value === "women";
}

export function clipKey(clip: Pick<ClipEntry, "playerId" | "stroke">): string {
  return `${clip.playerId}/${clip.stroke}`;
}

export function modelUrl(clip: Pick<ClipEntry, "glb" | "revision">): string {
  if (clip.revision == null) return clip.glb;
  const join = clip.glb.includes("?") ? "&" : "?";
  return `${clip.glb}${join}v=${clip.revision}`;
}
