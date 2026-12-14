import { Box3, Vector3, type AnimationMixer, type Bone, type Mesh, type Object3D, type SkinnedMesh } from "three";

export interface EnvelopeSample {
  time: number;
  /** 人（骨骼外扩）和球拍等随身部件，整段动画都必须完整留在画面里 */
  subject: Vector3[];
  /** 仍在人身边的球；飞远的球不记录 */
  balls: Vector3[][];
  /** 这一帧身体中心 */
  bodyCenter: Vector3;
  /** 这一帧躯干中心（骨盆、脊柱、双腿根部），用于让人物本身居中 */
  torsoCenter: Vector3;
  /** 这一帧从头顶到鞋底的身体高度范围 */
  bodyTop: number;
  bodyBottom: number;
}

export interface AnimationEnvelope {
  box: Box3;
  samples: EnvelopeSample[];
}

const BALL_NEAR = 4.6;
const TORSO_BONES = new Set(["root", "spine05", "spine01", "upperleg01l", "upperleg01r", "pelvis", "hips", "spine"]);

/**
 * 采样整段动画。只读动画，不改动作本身。
 */
export function animationEnvelope(
  root: Object3D,
  mixer: AnimationMixer | null,
  duration: number,
): AnimationEnvelope {
  const samples: EnvelopeSample[] = [];
  const box = new Box3();
  const steps = duration > 0 ? Math.min(240, Math.max(48, Math.ceil(duration * 30))) : 1;
  const point = new Vector3();

  for (let i = 0; i < steps; i += 1) {
    const time = steps === 1 ? 0 : (duration * i) / (steps - 1);
    if (mixer && duration > 0) mixer.setTime(Math.min(time, Math.max(duration - 1e-4, 0)));
    root.updateMatrixWorld(true);

    const subject: Vector3[] = [];
    const balls: Vector3[][] = [];
    const bones = new Box3();
    root.traverse((object) => {
      const bone = object as Bone;
      if (!bone.isBone) return;
      bone.getWorldPosition(point);
      bones.expandByPoint(point);
    });

    const bodyCenter = bones.isEmpty() ? new Vector3() : bones.getCenter(new Vector3());
    const torsoCenter = new Vector3();
    let torsoCount = 0;
    root.traverse((object) => {
      const bone = object as Bone;
      if (!bone.isBone || !TORSO_BONES.has((bone.name ?? "").toLowerCase())) return;
      torsoCenter.add(bone.getWorldPosition(new Vector3()));
      torsoCount += 1;
    });
    if (torsoCount > 0) torsoCenter.multiplyScalar(1 / torsoCount);
    else torsoCenter.copy(bodyCenter);
    let headY = -Infinity;
    let footY = Infinity;
    root.traverse((object) => {
      const bone = object as Bone;
      if (!bone.isBone) return;
      const name = (bone.name ?? "").toLowerCase();
      const y = bone.getWorldPosition(new Vector3()).y;
      if (name === "head") headY = Math.max(headY, y);
      if (name === "footl" || name === "footr" || name === "leftfoot" || name === "rightfoot") footY = Math.min(footY, y);
    });
    const bodyTop = Number.isFinite(headY) ? headY + 0.22 : bodyCenter.y + 0.9;
    const bodyBottom = Number.isFinite(footY) ? footY - 0.12 : 0;
    root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || (mesh as SkinnedMesh).isSkinnedMesh) return;
      if (!chainVisible(mesh)) return;
      const meshBox = worldBox(mesh);
      if (meshBox.isEmpty()) return;
      const name = ((mesh.name ?? "") + " " + (mesh.parent?.name ?? "")).toLowerCase();
      const corners: Vector3[] = [];
      for (const x of [meshBox.min.x, meshBox.max.x]) {
        for (const y of [meshBox.min.y, meshBox.max.y]) {
          for (const z of [meshBox.min.z, meshBox.max.z]) corners.push(new Vector3(x, y, z));
        }
      }
      if (name.includes("ball")) {
        const center = meshBox.getCenter(new Vector3());
        if (!bones.isEmpty() && center.distanceTo(bodyCenter) > BALL_NEAR) return;
        balls.push(corners);
      } else {
        subject.push(...corners);
      }
    });

    // 骨骼在身体内部：头顶、鞋底、四肢外侧都比骨骼略外扩
    if (!bones.isEmpty()) {
      const padded = bones.clone();
      padded.min.y -= 0.1;
      padded.max.y += 0.24;
      padded.min.x -= 0.14;
      padded.max.x += 0.14;
      padded.min.z -= 0.18;
      padded.max.z += 0.18;
      for (const x of [padded.min.x, padded.max.x]) {
        for (const y of [padded.min.y, padded.max.y]) {
          for (const z of [padded.min.z, padded.max.z]) subject.push(new Vector3(x, y, z));
        }
      }
    }

    for (const p of subject) box.expandByPoint(p);
    samples.push({ time, subject, balls, bodyCenter, torsoCenter, bodyTop, bodyBottom });
  }

  if (mixer && duration > 0) mixer.setTime(0);
  root.updateMatrixWorld(true);
  return { box, samples };
}

function chainVisible(object: Object3D): boolean {
  let current: Object3D | null = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

function worldBox(mesh: Mesh): Box3 {
  const box = new Box3();
  const position = mesh.geometry.getAttribute("position");
  if (!position) return box;
  const point = new Vector3();
  const stride = position.count > 6000 ? Math.ceil(position.count / 6000) : 1;
  for (let index = 0; index < position.count; index += stride) {
    point.fromBufferAttribute(position, index);
    point.applyMatrix4(mesh.matrixWorld);
    box.expandByPoint(point);
  }
  return box;
}
