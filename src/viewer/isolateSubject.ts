import { Box3, Vector3, type BufferAttribute, type Light, type Mesh, type Object3D, type SkinnedMesh } from "three";

const HIDE_TOKENS = [
  "court",
  "ground",
  "floor",
  "baseline",
  "sideline",
  "serviceline",
  "centerline",
  "grass",
  "turf",
  "stadium",
  "audience",
  "crowd",
  "spectator",
  "billboard",
  "banner",
  "skybox",
  "sky",
  "environment",
  "scenery",
  "fence",
  "umpire",
  "ballboy",
  "ballkid",
  "advert",
  "adboard",
  "grandstand",
  "backdrop",
  "venue",
  "hardcourt",
  "claycourt",
  "hoarding",
  "standee",
  "tennisnet",
  "courtnet",
  "net",
  "球场",
  "地面",
  "球网",
  "观众",
  "广告",
  "天空",
  "场馆",
];

const KEEP_TOKENS = [
  "ball",
  "racket",
  "racquet",
  "body",
  "arm",
  "leg",
  "head",
  "hair",
  "hand",
  "foot",
  "shoe",
  "shoes",
  "cloth",
  "skin",
  "torso",
  "hip",
  "player",
  "mannequin",
  "wrist",
  "thigh",
  "shin",
  "chest",
  "face",
  "finger",
  "neck",
  "spine",
  "pelvis",
  "shirt",
  "short",
  "shorts",
  "sock",
  "socks",
  "jersey",
  "sleeve",
  "headband",
  "eyebrow",
  "eyelash",
  "trainer",
  "athlete",
  "compression",
  "cuff",
  "hem",
];

/** 隐藏球场、地面、球网、观众、广告和环境。名字里带 court 的鞋和服装继续显示，动画曲线不改。 */
export function hideSurroundings(root: Object3D): void {
  root.traverse((object) => {
    if (object === root) return;
    if ((object as Light).isLight) {
      object.visible = false;
      return;
    }
    if (shouldHideByName(object.name)) object.visible = false;
  });

  const personBox = visibleBounds(root);
  const personHeight = personBox.isEmpty() ? 1.8 : personBox.getSize(new Vector3()).y;
  const huge = Math.max(personHeight * 1.35, 2.4);
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !isRendered(mesh) || nameKeeps(mesh.name)) return;
    const size = meshSize(mesh);
    const dims = [size.x, size.y, size.z].sort((a, b) => a - b);
    const thin = dims[0] < dims[2] * 0.08;
    if (thin && dims[2] > huge) mesh.visible = false;
  });
}

/** 只用骨骼估算身体中心，避免球拍把机位中心拉偏。 */
export function bodyFocusBounds(root: Object3D): Box3 {
  const box = new Box3();
  const point = new Vector3();
  root.updateWorldMatrix(true, true);
  root.traverse((object) => {
    const skinned = object as SkinnedMesh;
    if (!skinned.isSkinnedMesh || !isRendered(skinned) || skinned.skeleton.bones.length === 0) return;
    for (const bone of skinned.skeleton.bones) {
      bone.getWorldPosition(point);
      box.expandByPoint(point);
    }
  });
  if (!box.isEmpty()) box.expandByScalar(Math.max(box.getSize(point).y * 0.06, 0.04));
  return box;
}

export function visibleBounds(root: Object3D): Box3 {
  const box = new Box3();
  const point = new Vector3();
  const center = new Vector3();
  root.updateWorldMatrix(true, true);
  root.traverse((object) => {
    const skinned = object as SkinnedMesh;
    if (!skinned.isSkinnedMesh || !isRendered(skinned) || skinned.skeleton.bones.length === 0) return;
    for (const bone of skinned.skeleton.bones) {
      bone.getWorldPosition(point);
      box.expandByPoint(point);
    }
  });

  const body = box.clone();
  const bodySize = body.getSize(new Vector3());
  const reach = body.isEmpty() ? Number.POSITIVE_INFINITY : Math.max(bodySize.y * 1.35, 2.2);
  if (!body.isEmpty()) body.getCenter(center);

  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !isRendered(mesh) || (mesh as SkinnedMesh).isSkinnedMesh) return;
    const position = mesh.geometry.getAttribute("position") as BufferAttribute | undefined;
    if (!position) return;
    const meshBox = new Box3();
    for (let index = 0; index < position.count; index += 1) {
      point.fromBufferAttribute(position, index);
      point.applyMatrix4(mesh.matrixWorld);
      meshBox.expandByPoint(point);
    }
    if (meshBox.isEmpty()) return;
    if (!body.isEmpty() && meshBox.getCenter(point).distanceTo(center) > reach) return;
    box.union(meshBox);
  });

  if (!box.isEmpty()) box.expandByScalar(Math.max(box.getSize(point).y * 0.08, 0.05));
  return box;
}

export function shouldHideNodeName(name: string): boolean {
  if (!name || nameKeeps(name)) return false;
  const parts = words(name);
  return HIDE_TOKENS.some((token) => parts.some((part) => wordHit(part, token)));
}

function shouldHideByName(name: string): boolean {
  return shouldHideNodeName(name);
}

function nameKeeps(name: string): boolean {
  const parts = words(name);
  return KEEP_TOKENS.some((token) =>
    parts.some((part) => part === token || (token.length >= 4 && (part.startsWith(token) || part.endsWith(token)))),
  );
}

function words(name: string): string[] {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fff]+/)
    .filter((part) => part.length > 0);
}

function wordHit(part: string, token: string): boolean {
  if (part === token) return true;
  if (token.length >= 4 && (part.startsWith(token) || part.endsWith(token))) return true;
  return false;
}

function isRendered(object: Object3D): boolean {
  let current: Object3D | null = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

function meshSize(mesh: Mesh): Vector3 {
  const box = new Box3();
  const point = new Vector3();
  const position = mesh.geometry.getAttribute("position") as BufferAttribute | undefined;
  if (!position) return new Vector3();
  mesh.updateWorldMatrix(true, false);
  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index);
    point.applyMatrix4(mesh.matrixWorld);
    box.expandByPoint(point);
  }
  return box.getSize(new Vector3());
}
