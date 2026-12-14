import {
  ACESFilmicToneMapping,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MOUSE,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SpotLight,
  TOUCH,
  Vector3,
  WebGLRenderer,
  AnimationMixer,
  LoopRepeat,
  SRGBColorSpace,
  type AnimationAction,
  type AnimationClip,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { assertNever } from "../assertNever";
import { disposeObject, modelMarksPlaceholder, type LoadedModel } from "../loadModel";
import { animationEnvelope, type EnvelopeSample } from "./envelope";
import { hideSurroundings, visibleBounds } from "./isolateSubject";
import type { PresetId } from "./presets";

const END_EPSILON = 1e-4;

export interface LiveState {
  playing: boolean;
  speed: number;
  seekNonce: number;
  seekTime: number;
  presetNonce: number;
  preset: PresetId;
}

export interface ViewerInit {
  duration: number;
  hasAnimation: boolean;
  markedPlaceholder: boolean;
  animationCount: number;
}

export interface ViewerHandle {
  info: ViewerInit;
  dispose: () => void;
}

interface ViewerHooks {
  live: { current: LiveState };
  onTime: (time: number) => void;
  onUserOrbit: () => void;
}

interface Shot {
  position: Vector3;
  target: Vector3;
}

interface SafeRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function createViewer(mount: HTMLElement, model: LoadedModel, hooks: ViewerHooks): ViewerHandle {
  const scene = new Scene();

  const camera = new PerspectiveCamera(30, 1, 0.05, 200);
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";
  renderer.domElement.addEventListener("contextmenu", preventMenu);
  mount.appendChild(renderer.domElement);

  const hemi = new HemisphereLight(0xfff2e4, 0x15181d, 0.48);
  scene.add(hemi);

  const key = new DirectionalLight(0xfff0de, 1.48);
  key.position.set(2.6, 6.2, 3.8);
  scene.add(key);

  const fill = new DirectionalLight(0xc5d4f0, 0.38);
  fill.position.set(-4.0, 2.6, 2.4);
  scene.add(fill);

  const rim = new DirectionalLight(0xffe6cc, 1.05);
  rim.position.set(-1.4, 5.0, -4.8);
  scene.add(rim);

  const bloom = new SpotLight(0xffefd8, 3.2, 22, Math.PI / 4.2, 0.92, 1.15);
  bloom.position.set(0.15, 5.6, -4.2);
  bloom.target.position.set(0, 1.05, 0);
  scene.add(bloom);
  scene.add(bloom.target);

  const catchLight = new DirectionalLight(0xffffff, 0.2);
  catchLight.position.set(0.35, 2.0, 5.8);
  scene.add(catchLight);

  const mixer = new AnimationMixer(model.scene);
  const clip: AnimationClip | null = model.animations[0] ?? null;
  let action: AnimationAction | null = null;
  if (clip) {
    action = mixer.clipAction(clip);
    action.setLoop(LoopRepeat, Infinity);
    action.clampWhenFinished = false;
    action.enabled = true;
    action.play();
    mixer.setTime(0);
  }

  hideSurroundings(model.scene);
  plantOnGround(model.scene);
  scene.add(model.scene);

  const duration = clip?.duration ?? 0;
  const envelope = animationEnvelope(model.scene, clip ? mixer : null, duration);
  let box = envelope.box;
  if (box.isEmpty()) box = visibleBounds(model.scene);
  const samples: EnvelopeSample[] = envelope.samples;
  const size = box.getSize(new Vector3());
  const center = box.getCenter(new Vector3());
  const radius = Math.max(size.length(), 1);

  // 摄影棚地面：很淡的暖色地光 + 分层接触阴影，没有球场线
  const floorSpan = Math.max(size.x, size.z, 2) * 1.2;
  const floorGlow = radialPlane(floorSpan * 2.6, floorSpan * 1.9, [
    [0, "rgba(226, 200, 160, 0.34)"],
    [0.35, "rgba(160, 136, 106, 0.18)"],
    [0.7, "rgba(70, 60, 50, 0.06)"],
    [1, "rgba(0, 0, 0, 0)"],
  ]);
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.set(center.x, 0.0, center.z);
  floorGlow.renderOrder = -4;
  scene.add(floorGlow);

  const shadowSpan = Math.max(Math.min(size.x, size.z) * 0.9, 1.1);
  const contact = radialPlane(shadowSpan * 2.2, shadowSpan * 1.5, [
    [0, "rgba(0, 0, 0, 0.88)"],
    [0.28, "rgba(0, 0, 0, 0.6)"],
    [0.6, "rgba(0, 0, 0, 0.18)"],
    [1, "rgba(0, 0, 0, 0)"],
  ]);
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(center.x, 0.004, center.z);
  contact.renderOrder = -3;
  scene.add(contact);

  const core = radialPlane(shadowSpan * 0.95, shadowSpan * 0.62, [
    [0, "rgba(0, 0, 0, 0.7)"],
    [0.5, "rgba(0, 0, 0, 0.34)"],
    [1, "rgba(0, 0, 0, 0)"],
  ]);
  core.rotation.x = -Math.PI / 2;
  core.position.set(center.x, 0.006, center.z);
  core.renderOrder = -2;
  scene.add(core);

  camera.near = Math.max(radius / 200, 0.02);
  camera.far = radius * 80;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.zoomToCursor = true;
  controls.minDistance = radius * 0.2;
  controls.maxDistance = radius * 10;
  controls.minPolarAngle = 0.02;
  controls.maxPolarAngle = Math.PI * 0.995;
  controls.mouseButtons = {
    LEFT: MOUSE.ROTATE,
    MIDDLE: MOUSE.DOLLY,
    RIGHT: MOUSE.PAN,
  };
  controls.touches = {
    ONE: TOUCH.ROTATE,
    TWO: TOUCH.DOLLY_PAN,
  };

  let userMoved = false;
  const markUser = () => {
    userMoved = true;
    hooks.onUserOrbit();
  };
  controls.addEventListener("start", markUser);

  let activePreset: PresetId = "original";
  let portraitFollow = false;
  let portraitDistance = 0;
  let portraitDirection = new Vector3(0, 0, 1);
  const portraitBaseTarget = new Vector3();

  const directionFor = (preset: PresetId): Vector3 => {
    switch (preset) {
      case "front":
        return new Vector3(0, 0.03, 1).normalize();
      case "side":
        return new Vector3(-1, 0.03, 0.04).normalize();
      case "back":
        return new Vector3(0, 0.03, -1).normalize();
      case "top":
        return new Vector3(0, 1.2, 0.1).normalize();
      case "original":
        return new Vector3(0.04, 0.03, 1).normalize();
      default:
        return assertNever(preset);
    }
  };

  const fitAndApply = (preset: PresetId) => {
    const width = mount.clientWidth;
    const height = mount.clientHeight;
    if (width === 0 || height === 0) return;
    const portrait = height / width > 1.15;
    camera.fov = portrait ? 36 : 30;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const safe = measureSafeRect(mount, portrait);
    const shot = fitShot(samples, box, directionFor(preset), camera, safe, width, height, portrait);
    applyShot(camera, controls, shot);
    portraitFollow = false;
    if (portrait) {
      const close = portraitCloseDistance(samples, directionFor(preset), camera, safe, width, height, shot);
      if (close !== null && close < camera.position.distanceTo(controls.target) * 0.98) {
        portraitFollow = true;
        portraitDistance = close;
        portraitDirection = directionFor(preset);
        portraitBaseTarget.copy(controls.target);
        applyPortraitFollow(readTimeSafe());
      }
    }
  };

  const readTimeSafe = () => (action && clip ? action.time : 0);

  const applyPortraitFollow = (time: number) => {
    if (!portraitFollow) return;
    const width = mount.clientWidth;
    const height = mount.clientHeight;
    if (width === 0 || height === 0) return;
    const safe = measureSafeRect(mount, true);
    const shot = portraitFollowTarget(samples, time, portraitBaseTarget, portraitDirection, camera, safe, width, height, portraitDistance);
    controls.target.copy(shot.target);
    camera.position.copy(shot.target).addScaledVector(portraitDirection, shot.distance);
    camera.up.set(0, 1, 0);
    camera.lookAt(shot.target);
    camera.updateProjectionMatrix();
  };

  const resize = () => {
    const width = mount.clientWidth;
    const height = mount.clientHeight;
    if (width === 0 || height === 0) return;
    camera.aspect = width / height;
    renderer.setSize(width, height, false);
    if (!userMoved) fitAndApply(activePreset);
    else camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(() => resize());
  observer.observe(mount);
  renderer.setSize(Math.max(mount.clientWidth, 1), Math.max(mount.clientHeight, 1), false);
  fitAndApply("original");

  let stopped = false;
  let frameId = 0;
  let lastSeek = -1;
  let lastPreset = -1;
  let previousNow = performance.now();

  const seekTo = (seconds: number) => {
    if (!action || !clip || !(clip.duration > 0)) return;
    const clamped = MathUtils.clamp(seconds, 0, clip.duration);
    const sample = clamped >= clip.duration ? Math.max(clip.duration - END_EPSILON, 0) : clamped;
    const previousScale = mixer.timeScale || 1;
    mixer.timeScale = 1;
    mixer.setTime(sample);
    mixer.timeScale = previousScale;
  };

  const readTime = () => (action && clip ? action.time : 0);

  const publish = () => {
    const canvas = renderer.domElement;
    const position = camera.position;
    canvas.dataset.camera = position.x.toFixed(3) + "," + position.y.toFixed(3) + "," + position.z.toFixed(3);
    canvas.dataset.distance = position.distanceTo(controls.target).toFixed(3);
    const target = controls.target;
    canvas.dataset.target = target.x.toFixed(3) + "," + target.y.toFixed(3) + "," + target.z.toFixed(3);
    canvas.dataset.time = readTime().toFixed(4);
  };

  const tick = (now: number) => {
    if (stopped) return;
    const delta = Math.min(0.05, Math.max(0, (now - previousNow) / 1000));
    previousNow = now;
    const live = hooks.live.current;
    if (live.seekNonce !== lastSeek) {
      lastSeek = live.seekNonce;
      seekTo(live.seekTime);
    }
    if (live.presetNonce !== lastPreset) {
      lastPreset = live.presetNonce;
      if (lastPreset > 0 || live.presetNonce >= 0) {
        activePreset = live.preset;
        userMoved = false;
        fitAndApply(activePreset);
      }
    }
    if (action && live.playing) {
      mixer.timeScale = live.speed > 0 ? live.speed : 1;
      mixer.update(delta);
    }
    controls.update();
    if (portraitFollow && !userMoved) applyPortraitFollow(readTimeSafe());
    renderer.render(scene, camera);
    publish();
    hooks.onTime(readTime());
    frameId = requestAnimationFrame(tick);
  };
  publish();
  frameId = requestAnimationFrame(tick);

  return {
    info: {
      duration,
      hasAnimation: Boolean(clip && clip.duration > 0),
      markedPlaceholder: modelMarksPlaceholder(model),
      animationCount: model.animations.length,
    },
    dispose: () => {
      stopped = true;
      cancelAnimationFrame(frameId);
      observer.disconnect();
      controls.removeEventListener("start", markUser);
      controls.dispose();
      renderer.domElement.removeEventListener("contextmenu", preventMenu);
      renderer.dispose();
      renderer.domElement.remove();
      disposeObject(scene);
    },
  };
}

function preventMenu(event: Event): void {
  event.preventDefault();
}

function plantOnGround(root: LoadedModel["scene"]): void {
  root.updateMatrixWorld(true);
  const box = visibleBounds(root);
  if (box.isEmpty()) return;
  const center = box.getCenter(new Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box.min.y;
  root.updateMatrixWorld(true);
}

function applyShot(camera: PerspectiveCamera, controls: OrbitControls, shot: Shot): void {
  camera.position.copy(shot.position);
  controls.target.copy(shot.target);
  camera.up.set(0, 1, 0);
  camera.lookAt(shot.target);
  camera.updateProjectionMatrix();
  controls.update();
}

/** 读取顶部文字和底部控制栏的位置，换算成画面里必须留空的安全边距（像素）。 */
function measureSafeRect(mount: HTMLElement, portrait: boolean): SafeRect {
  const rect = mount.getBoundingClientRect();
  const width = rect.width || mount.clientWidth;
  const height = rect.height || mount.clientHeight;
  let top = portrait ? 16 : 40;
  let bottom = 20;
  // 状态标注已移到左下角，不再占用顶部安全区
  if (portrait) {
    const hudTop = document.querySelector(".hud-top");
    if (hudTop) {
      let lowest = hudTop.getBoundingClientRect().top;
      hudTop.querySelectorAll("*").forEach((node) => {
        const r = node.getBoundingClientRect();
        if (r.height > 0 && r.width > 0) lowest = Math.max(lowest, r.bottom);
      });
      top = Math.max(top, lowest - rect.top + 14);
    }
  }
  const dock = document.querySelector(".dock");
  if (dock) {
    const d = dock.getBoundingClientRect();
    if (d.height > 0) bottom = Math.max(bottom, rect.bottom - d.top + 16);
  }
  const note = document.querySelector(".roster-note");
  if (note) {
    const n = note.getBoundingClientRect();
    if (n.height > 0) bottom = Math.max(bottom, rect.bottom - n.top + 12);
  }
  const side = portrait ? 6 : 28;
  top = Math.min(top, height * 0.4);
  bottom = Math.min(bottom, height * 0.35);
  return { left: side, right: width - side, top, bottom: height - bottom };
}

/**
 * 取景：
 * 1. 人、球拍、头、鞋在整段动画里都必须落在安全区域（顶部文字与底部控制栏之间）。
 * 2. 视线对准整段动画里躯干的平均位置，让人物本身居中；人物在动作中会移动，所以取平均。
 * 3. 在不裁掉人、球拍的前提下，把整段动作的可见范围在安全区里居中，并尽量放大。
 * 4. 球：发球抛起、仍在人物上方附近的球尽量留在画面里；飞远的球允许出画，不为它缩小人物。
 */
function fitShot(
  samples: EnvelopeSample[],
  box: { getCenter: (v: Vector3) => Vector3 },
  direction: Vector3,
  camera: PerspectiveCamera,
  safe: SafeRect,
  width: number,
  height: number,
  portrait: boolean,
): Shot {
  const subject: Vector3[] = [];
  const torsoAvg = new Vector3();
  let count = 0;
  for (const sample of samples) {
    subject.push(...sample.subject);
    torsoAvg.add(sample.torsoCenter ?? sample.bodyCenter);
    count += 1;
  }
  if (count > 0) torsoAvg.multiplyScalar(1 / count);
  else torsoAvg.copy(box.getCenter(new Vector3()));
  if (subject.length === 0) subject.push(torsoAvg.clone());

  const forward = direction.clone().normalize().negate();
  const up0 = new Vector3(0, 1, 0);
  if (Math.abs(forward.dot(up0)) > 0.999) up0.set(0, 0, -1);
  const right = new Vector3().crossVectors(forward, up0).normalize();
  const up = new Vector3().crossVectors(right, forward).normalize();

  const tanV = Math.tan(MathUtils.degToRad(camera.fov) / 2);
  const tanH = tanV * camera.aspect;
  const ndcL = (safe.left / width) * 2 - 1;
  const ndcR = (safe.right / width) * 2 - 1;
  const ndcT = 1 - (safe.top / height) * 2;
  const ndcB = 1 - (safe.bottom / height) * 2;
  // 屏幕边缘（不含安全边距），飞出安全区但仍在画面内的球也算可见
  const edgeL = -1;
  const edgeR = 1;
  const edgeT = 1;
  const edgeB = -1;

  const solve = (points: Vector3[], target: Vector3) => {
    let needed = 0.5;
    for (const p of points) {
      const rel = p.clone().sub(target);
      const x = rel.dot(right);
      const y = rel.dot(up);
      const z = rel.dot(forward);
      const limits: Array<[number, number]> = [
        [x - ndcR * tanH * z, ndcR * tanH],
        [ndcL * tanH * z - x, -ndcL * tanH],
        [y - ndcT * tanV * z, ndcT * tanV],
        [ndcB * tanV * z - y, -ndcB * tanV],
      ];
      for (const [num, den] of limits) {
        if (den > 1e-6) needed = Math.max(needed, num / den);
      }
      needed = Math.max(needed, -z + camera.near * 4 + 0.2);
    }
    return needed * 1.015;
  };

  const bounds = (points: Vector3[], target: Vector3, distance: number) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      const rel = p.clone().sub(target);
      const depth = rel.dot(forward) + distance;
      if (depth <= 1e-4) continue;
      const nx = rel.dot(right) / (depth * tanH);
      const ny = rel.dot(up) / (depth * tanV);
      minX = Math.min(minX, nx);
      maxX = Math.max(maxX, nx);
      minY = Math.min(minY, ny);
      maxY = Math.max(maxY, ny);
    }
    return { minX, maxX, minY, maxY };
  };

  // 最近的可行取景：把人和球拍的整体范围放在安全区中央
  const unionTarget = torsoAvg.clone();
  let unionDistance = solve(subject, unionTarget);
  for (let iter = 0; iter < 10; iter += 1) {
    unionDistance = solve(subject, unionTarget);
    const b = bounds(subject, unionTarget, unionDistance);
    const dx = (b.minX + b.maxX) / 2 - (ndcL + ndcR) / 2;
    const dy = (b.minY + b.maxY) / 2 - (ndcT + ndcB) / 2;
    if (Math.abs(dx) < 0.002 && Math.abs(dy) < 0.002) break;
    unionTarget.addScaledVector(right, dx * unionDistance * tanH);
    unionTarget.addScaledVector(up, dy * unionDistance * tanV);
  }
  unionDistance = solve(subject, unionTarget);

  // 人物居中：水平方向对准躯干平均位置；若因此需要明显拉远，就向整体居中退让
  const target = unionTarget.clone();
  const torsoOffset = torsoAvg.clone().sub(unionTarget).dot(right);
  let lo = 0;
  let hi = 1;
  const trialTarget = (k: number) => unionTarget.clone().addScaledVector(right, torsoOffset * k);
  if (solve(subject, trialTarget(1)) <= unionDistance * 1.03) {
    lo = 1;
  } else {
    for (let i = 0; i < 14; i += 1) {
      const mid = (lo + hi) / 2;
      if (solve(subject, trialTarget(mid)) <= unionDistance * 1.03) lo = mid;
      else hi = mid;
    }
  }
  target.copy(trialTarget(lo));
  let distance = solve(subject, target);

  // 在不拉远的前提下，把动作范围的留白尽量均分，并让躯干尽量靠近中央
  {
    const step = 0.04;
    let bestScore = Infinity;
    let bestTarget = target.clone();
    const base = target.clone();
    for (let ir = -14; ir <= 14; ir += 1) {
      for (let iu = -10; iu <= 10; iu += 1) {
        const t = base.clone().addScaledVector(right, ir * step).addScaledVector(up, iu * step);
        const need = solve(subject, t);
        if (need > distance * 1.001) continue;
        const b = bounds(subject, t, distance);
        const padL = b.minX - ndcL;
        const padR = ndcR - b.maxX;
        const padB = b.minY - ndcB;
        const padT = ndcT - b.maxY;
        const torsoNdc = torsoAvg.clone().sub(t).dot(right) / ((torsoAvg.clone().sub(t).dot(forward) + distance) * tanH);
        const score = Math.abs(padL - padR) * 0.6 + Math.abs(padT - padB) + Math.abs(torsoNdc - (ndcL + ndcR) / 2) * 1.2;
        if (score < bestScore) {
          bestScore = score;
          bestTarget = t;
        }
      }
    }
    target.copy(bestTarget);
    distance = Math.max(distance, solve(subject, target));
  }

  // 默认看到的是动作开头：在整段动作仍完整留在画面里的前提下，尽量让开头的人物靠近中央。
  // 只平移、不拉远；人物在动作中移动时，取「开头」与「全程平均」之间能做到的位置。
  {
    const earlyCount = Math.max(1, Math.round(samples.length * 0.1));
    const early = new Vector3();
    for (let i = 0; i < earlyCount; i += 1) early.add(samples[i].torsoCenter ?? samples[i].bodyCenter);
    early.multiplyScalar(1 / earlyCount);
    const cxNdc = (ndcL + ndcR) / 2;
    const torsoNdc = (p: Vector3, t: Vector3, d: number) => {
      const rel = p.clone().sub(t);
      return rel.dot(right) / ((rel.dot(forward) + d) * tanH);
    };
    const base = target.clone();
    let bestScore = Infinity;
    let bestTarget = base.clone();
    for (let ir = -30; ir <= 30; ir += 1) {
      const t = base.clone().addScaledVector(right, ir * 0.025);
      if (solve(subject, t) > distance * 1.001) continue;
      const e = torsoNdc(early, t, distance);
      const m = torsoNdc(torsoAvg, t, distance);
      // 开头人物优先，全程平均也不能偏得太多
      const score = Math.abs(e - cxNdc) * 1.0 + Math.abs(m - cxNdc) * 0.45;
      if (score < bestScore - 1e-6) {
        bestScore = score;
        bestTarget = t;
      }
    }
    target.copy(bestTarget);
    distance = Math.max(distance, solve(subject, target));
  }

  // 球：只考虑仍在人物上方、水平距离不远的抛球；飞远的球不参与取景。
  const tossPoints: Vector3[] = [];
  let tossGroups = 0;
  let tossInside = 0;
  const inView = (group: Vector3[], t: Vector3, d: number) => {
    for (const p of group) {
      const rel = p.clone().sub(t);
      const depth = rel.dot(forward) + d;
      if (depth <= 1e-4) return false;
      const nx = rel.dot(right) / (depth * tanH);
      const ny = rel.dot(up) / (depth * tanV);
      if (nx < edgeL || nx > edgeR || ny < edgeB || ny > edgeT) return false;
    }
    return true;
  };
  const tossGroupsList: Vector3[][] = [];
  for (const sample of samples) {
    for (const group of sample.balls) {
      const c = group.reduce((acc, p) => acc.add(p), new Vector3()).multiplyScalar(1 / Math.max(group.length, 1));
      const horizontal = Math.hypot(c.x - sample.bodyCenter.x, c.z - sample.bodyCenter.z);
      if (c.y > sample.bodyCenter.y + 0.9 && horizontal < 2.2) {
        tossGroups += 1;
        tossGroupsList.push(group);
        tossPoints.push(...group);
      }
    }
  }
  if (tossGroups > 0) {
    tossInside = tossGroupsList.filter((g) => inView(g, target, distance)).length;
    if (tossInside < tossGroups) {
      // 在人物最多缩小 tossZoom 的前提下，联合搜索「向下平移 + 拉远」，尽量多留住抛球
      const maxZoom = portrait ? 1.08 : 1.24;
      const base = target.clone();
      const baseDistance = distance;
      let best = { target: base.clone(), distance: baseDistance, inside: tossInside };
      for (let iu = 0; iu <= 16; iu += 1) {
        const t = base.clone().addScaledVector(up, iu * 0.05);
        const need = Math.max(baseDistance, solve(subject, t));
        if (need > baseDistance * maxZoom) continue;
        // 从刚好装下人物的距离开始，逐步拉远直到抛球全部进入或到达上限
        let d = need;
        const cap = baseDistance * maxZoom;
        let inside = tossGroupsList.filter((g) => inView(g, t, d)).length;
        while (inside < tossGroups && d < cap) {
          d = Math.min(cap, d * 1.02);
          inside = tossGroupsList.filter((g) => inView(g, t, d)).length;
        }
        if (inside > best.inside || (inside === best.inside && d < best.distance - 1e-3)) {
          best = { target: t, distance: d, inside };
        }
      }
      target.copy(best.target);
      distance = best.distance;
    }
  }

  return {
    position: target.clone().addScaledVector(direction.clone().normalize(), distance),
    target,
  };
}


/**
 * 竖屏放大：整段动作的横向挥拍范围比屏幕宽，固定机位只能把人物缩得很小。
 * 竖屏改为跟随当前这一帧的人和球拍，取景距离按「站立身高约占可用高度 62%」来定，
 * 同时保证当前帧的人、球拍、头、鞋都在画面内。飞远的球不参与。
 */
function portraitCloseDistance(
  samples: EnvelopeSample[],
  direction: Vector3,
  camera: PerspectiveCamera,
  safe: SafeRect,
  width: number,
  height: number,
  shot: Shot,
): number | null {
  if (samples.length === 0) return null;
  const early = samples[0];
  const standing = Math.max(0.5, early.bodyTop - early.bodyBottom);
  const safeH = Math.max(1, safe.bottom - safe.top);
  const tanV = Math.tan(MathUtils.degToRad(camera.fov) / 2);
  const desiredPx = safeH * 0.62;
  // 站立身高在画面中的像素高度 ≈ standing / (2 * distance * tanV) * height
  let distance = (standing * height) / (desiredPx * 2 * tanV);

  const forward = direction.clone().normalize().negate();
  const up0 = new Vector3(0, 1, 0);
  if (Math.abs(forward.dot(up0)) > 0.999) up0.set(0, 0, -1);
  const right = new Vector3().crossVectors(forward, up0).normalize();
  void 0;
  const tanH = tanV * camera.aspect;
  const safeW = Math.max(1, safe.right - safe.left);

  // 单帧里人和球拍的横向宽度不能超出屏幕
  let maxFrameWidth = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const sample of samples) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of sample.subject) {
      const x = p.dot(right);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    if (Number.isFinite(lo)) maxFrameWidth = Math.max(maxFrameWidth, hi - lo);
  }
  if (maxFrameWidth > 0) {
    const widthDistance = (maxFrameWidth * width) / (safeW * 0.96 * 2 * tanH);
    distance = Math.max(distance, widthDistance);
  }
  // 竖直方向：整段动作的头、鞋、球拍都要留在顶部文字和底部控制栏之间
  if (Number.isFinite(minY) && Number.isFinite(maxY)) {
    const verticalDistance = ((maxY - minY) * height) / (safeH * 0.96 * 2 * tanV);
    distance = Math.max(distance, verticalDistance);
  }
  void shot;
  return distance;
}

// 竖屏跟随时，人和球拍离左右边缘至少留这么多像素，避免深色球拍贴边看起来像被切掉
const PORTRAIT_SIDE_MARGIN = 26;

function portraitFollowTarget(
  samples: EnvelopeSample[],
  time: number,
  baseTarget: Vector3,
  direction: Vector3,
  camera: PerspectiveCamera,
  safe: SafeRect,
  width: number,
  height: number,
  distance: number,
): { target: Vector3; distance: number } {
  const forward = direction.clone().normalize().negate();
  const up0 = new Vector3(0, 1, 0);
  if (Math.abs(forward.dot(up0)) > 0.999) up0.set(0, 0, -1);
  const right = new Vector3().crossVectors(forward, up0).normalize();
  const tanV = Math.tan(MathUtils.degToRad(camera.fov) / 2);
  const tanH = tanV * camera.aspect;

  // 取当前时间附近的样本，并带上相邻样本，覆盖样本之间的姿态
  let index = 0;
  let best = Infinity;
  for (let i = 0; i < samples.length; i += 1) {
    const d = Math.abs(samples[i].time - time);
    if (d < best) {
      best = d;
      index = i;
    }
  }
  const points: Vector3[] = [];
  for (let i = Math.max(0, index - 1); i <= Math.min(samples.length - 1, index + 1); i += 1) {
    points.push(...samples[i].subject);
  }
  const sample = samples[index];
  const target = baseTarget.clone();
  if (points.length === 0) return { target, distance };

  const margin = Math.max(safe.left, PORTRAIT_SIDE_MARGIN);
  const ndcL = (margin / width) * 2 - 1;
  const ndcR = ((width - margin) / width) * 2 - 1;
  const targetFwd = target.dot(forward);
  // 每个点按自己的深度计算：视线目标沿 right 轴可落在哪个区间，仍能让这个点留在边距以内
  const interval = (dist: number) => {
    let allowedMin = -Infinity;
    let allowedMax = Infinity;
    for (const p of points) {
      const depth = p.dot(forward) - targetFwd + dist;
      if (depth <= 0.05) continue;
      const x = p.dot(right);
      allowedMin = Math.max(allowedMin, x - ndcR * tanH * depth);
      allowedMax = Math.min(allowedMax, x - ndcL * tanH * depth);
    }
    return { allowedMin, allowedMax };
  };
  // 这一帧加上边距后放不下时，只在这一帧稍微拉远，开头站立帧不受影响
  let dist = distance;
  if (interval(dist).allowedMin > interval(dist).allowedMax) {
    let lo = dist;
    let hi = dist * 1.6;
    for (let k = 0; k < 24; k += 1) {
      const mid = (lo + hi) / 2;
      if (interval(mid).allowedMin > interval(mid).allowedMax) lo = mid;
      else hi = mid;
    }
    dist = hi * 1.005;
  }
  const { allowedMin, allowedMax } = interval(dist);
  const torsoX = sample.torsoCenter.dot(right);
  let wanted = torsoX;
  if (allowedMin <= allowedMax) {
    wanted = Math.min(Math.max(torsoX, allowedMin), allowedMax);
  } else {
    wanted = (allowedMin + allowedMax) / 2;
  }
  const current = target.dot(right);
  target.addScaledVector(right, wanted - current);
  void height;
  return { target, distance: dist };
}

function radialPlane(width: number, depth: number, stops: Array<[number, string]>): Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [offset, color] of stops) gradient.addColorStop(offset, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });
  void Matrix4;
  void Color;
  return new Mesh(new PlaneGeometry(width, depth), material);
}
