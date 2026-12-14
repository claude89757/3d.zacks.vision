import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { AnimationClip, BufferGeometry, Camera, Group, Material, Mesh, Object3D, Texture } from "three";

export interface LoadedModel {
  scene: Group;
  animations: AnimationClip[];
  cameras: Camera[];
}

export type FetchModelResult =
  | { status: "ready"; buffer: ArrayBuffer }
  | { status: "missing" }
  | { status: "error"; message: string };

export async function fetchModelBuffer(url: string, signal: AbortSignal): Promise<FetchModelResult> {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (signal.aborted) throw error;
    return { status: "error", message: "网络错误" };
  }
  if (response.status === 404) return { status: "missing" };
  if (!response.ok) return { status: "error", message: `HTTP ${response.status}` };
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength < 20) return { status: "error", message: "文件过小" };
  return { status: "ready", buffer };
}

export function parseGltf(buffer: ArrayBuffer): Promise<LoadedModel> {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(
      buffer,
      "",
      (gltf) => {
        resolve({
          scene: gltf.scene,
          animations: gltf.animations,
          cameras: gltf.cameras,
        });
      },
      (error) => {
        reject(error instanceof Error ? error : new Error("无法解析 glb"));
      },
    );
  });
}

export function modelMarksPlaceholder(model: LoadedModel): boolean {
  let marked = false;
  model.scene.traverse((object) => {
    if (isPlaceholderData(object.userData)) marked = true;
  });
  for (const clip of model.animations) {
    if (clip.name.includes("placeholder") || clip.name.includes("not-astra")) marked = true;
    if (isPlaceholderData(clip.userData)) marked = true;
  }
  return marked;
}

function isPlaceholderData(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const record = data as Record<string, unknown>;
  if (record.placeholder === true) return true;
  return typeof record.label === "string" && record.label.includes("非 Astra");
}

export function disposeObject(root: Object3D): void {
  const materials = new Set<Material>();
  const geometries = new Set<BufferGeometry>();
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    if (Array.isArray(mesh.material)) {
      for (const material of mesh.material) materials.add(material);
    } else {
      materials.add(mesh.material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (isTexture(value)) value.dispose();
    }
    material.dispose();
  }
}

function isTexture(value: unknown): value is Texture {
  return Boolean(value) && typeof value === "object" && (value as { isTexture?: boolean }).isTexture === true;
}
