import { Vector3, type Box3, type Camera } from "three";
import { assertNever } from "../assertNever";

export type PresetId = "front" | "side" | "back" | "top" | "original";

export interface Shot {
  position: Vector3;
  target: Vector3;
}

export const PRESET_ORDER: PresetId[] = ["front", "side", "back", "top", "original"];

export function presetLabel(preset: PresetId): string {
  switch (preset) {
    case "front":
      return "正面";
    case "side":
      return "侧面";
    case "back":
      return "背面";
    case "top":
      return "顶部";
    case "original":
      return "自由";
    default:
      return assertNever(preset);
  }
}

export function framedShots(box: Box3): Record<Exclude<PresetId, "original">, Shot> {
  const size = box.getSize(new Vector3());
  const look = new Vector3(
    (box.min.x + box.max.x) / 2,
    box.min.y + size.y * 0.46,
    (box.min.z + box.max.z) / 2,
  );
  const dist = Math.max(size.y * 2.05, size.x * 2.15, size.z * 1.82, 2.35);
  return {
    front: shot(look.x, look.y, look.z + dist, look),
    side: shot(look.x - dist, look.y, look.z + dist * 0.04, look),
    back: shot(look.x, look.y, look.z - dist, look),
    top: shot(look.x, look.y + dist * 1.15, look.z + Math.max(dist * 0.1, 0.28), look),
  };
}

export function openingShot(box: Box3): Shot {
  const front = framedShots(box).front;
  const look = front.target;
  const dist = front.position.distanceTo(look);
  return {
    position: new Vector3(look.x + dist * 0.04, look.y + dist * 0.03, look.z + dist),
    target: look.clone(),
  };
}

export function shotFromCamera(camera: Camera, box: Box3): Shot | null {
  camera.updateMatrixWorld(true);
  const position = new Vector3();
  const direction = new Vector3();
  camera.getWorldPosition(position);
  camera.getWorldDirection(direction);
  if (direction.lengthSq() < 1e-8) return null;
  direction.normalize();
  const size = box.getSize(new Vector3());
  const center = new Vector3(
    (box.min.x + box.max.x) / 2,
    box.min.y + size.y * 0.55,
    (box.min.z + box.max.z) / 2,
  );
  const along = center.clone().sub(position).dot(direction);
  const dist = Math.max(along, Math.max(size.y, 1));
  if (!Number.isFinite(position.x + dist)) return null;
  return {
    position,
    target: position.clone().add(direction.multiplyScalar(dist)),
  };
}

function shot(x: number, y: number, z: number, target: Vector3): Shot {
  return {
    position: new Vector3(x, y, z),
    target: target.clone(),
  };
}
