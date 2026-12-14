import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

if (typeof globalThis.self === "undefined") globalThis.self = globalThis;

if (typeof globalThis.FileReader === "undefined") {
  globalThis.FileReader = class FileReader {
    constructor() {
      this.onloadend = null;
      this.result = null;
    }

    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buffer) => {
        this.result = buffer;
        setTimeout(() => this.onloadend?.(), 0);
      });
    }
  };
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const force = process.argv.includes("--force");
const manifest = JSON.parse(readFileSync(path.join(root, "public/models/manifest.json"), "utf8"));
const LABEL = "占位，非 Astra 重建";

const styles = {
  zverev: { height: 1.98, shirt: 0x1e4f8a, time: 1.06, amp: 1.03, twist: 4 },
  sinner: { height: 1.91, shirt: 0xc4492c, time: 0.96, amp: 0.97, twist: -3 },
  alcaraz: { height: 1.83, shirt: 0xd7a21a, time: 0.92, amp: 1.07, twist: 6 },
  rybakina: { height: 1.84, shirt: 0x2a9d8f, time: 1.02, amp: 1.05, twist: 2 },
  andreeva: { height: 1.75, shirt: 0x6d5bd0, time: 1.0, amp: 0.95, twist: -2 },
  sabalenka: { height: 1.82, shirt: 0xb4234a, time: 0.94, amp: 1.09, twist: 5 },
};

const forehandTimes = [0, 0.3, 0.55, 0.74, 1.02, 1.65];
const serveTimes = [0, 0.38, 0.72, 0.96, 1.22, 1.9];

const forehand = [
  pose("ready", [6, 12, 0], [8, 18, 0], [-4, -6, 0], [-62, 12, -28], [-28, 0, 8], [-8, 0, 0], [-36, -8, 24], [-18, 0, 0], [-10, 6, 0], [16, 0, 0], [-16, -4, 0], [20, 0, 0]),
  pose("coil", [8, 34, 0], [12, 52, 0], [-2, -18, 0], [-48, 22, -68], [-46, 8, 12], [6, 12, -18], [-22, 4, 32], [-12, 0, 0], [-22, 8, 0], [30, 0, 0], [-8, -2, 0], [12, 0, 0]),
  pose("slot", [4, 12, 0], [6, 10, 0], [-6, -4, 0], [-78, 4, -36], [-22, 0, 4], [-16, 0, 0], [-28, 6, 18], [-16, 0, 0], [-8, 4, 0], [14, 0, 0], [-18, 0, 0], [22, 0, 0]),
  pose("contact", [2, -16, 0], [4, -24, 0], [0, 10, 0], [-70, -8, 42], [-24, 0, 6], [-6, 0, 8], [-18, 6, 14], [-12, 0, 0], [6, -4, 0], [8, 0, 0], [-8, 2, 0], [12, 0, 0]),
  pose("follow", [8, -30, 0], [14, -52, 0], [6, 18, 0], [-36, -16, 62], [-38, 0, 8], [12, 0, 28], [-16, 0, -8], [-8, 0, 0], [12, -6, 0], [10, 0, 0], [-4, 4, 0], [8, 0, 0]),
];
forehand.push(clonePose(forehand[0], "ready"));

const serve = [
  pose("ready", [4, 0, 0], [6, 0, 0], [0, 0, 0], [-48, 8, -18], [-24, 0, 0], [0, 0, 0], [-42, -6, 16], [-16, 0, 0], [-8, 0, 0], [12, 0, 0], [-8, 0, 0], [12, 0, 0]),
  pose("load", [16, 14, 0], [14, 20, 0], [-8, 4, 0], [-36, 18, -42], [-40, 0, 6], [8, 0, -10], [-150, 0, 12], [-8, 0, 0], [-26, 0, 0], [38, 0, 0], [-26, 0, 0], [38, 0, 0]),
  pose("trophy", [6, 22, 0], [-10, 30, 0], [-22, 6, 0], [-158, 12, -22], [-72, 0, 8], [16, 0, 0], [-118, -4, 18], [-6, 0, 0], [-12, 2, 0], [18, 0, 0], [-8, 0, 0], [10, 0, 0]),
  pose("contact", [-2, 2, 0], [-6, -6, 0], [-24, 0, 0], [-172, 0, 8], [-8, 0, 0], [0, 0, 0], [-36, 0, 22], [-12, 0, 0], [10, 0, 0], [6, 0, 0], [-4, 0, 0], [8, 0, 0]),
  pose("follow", [10, -24, 0], [16, -34, 0], [-4, -8, 0], [-58, -8, 58], [-28, 0, 6], [8, 0, 20], [-20, 0, 16], [-10, 0, 0], [6, -4, 0], [10, 0, 0], [-10, 2, 0], [14, 0, 0]),
];
serve.push(clonePose(serve[0], "ready"));

const forehandBall = [
  [-0.48, 1.12, 0.58],
  [-0.3, 1.08, 0.5],
  [-0.08, 1.12, 0.46],
  [0.16, 1.22, 0.5],
  [0.46, 1.42, 0.34],
  [-0.48, 1.12, 0.58],
];

const serveBall = [
  [0.16, 1.02, 0.32],
  [0.06, 1.72, 0.18],
  [0.02, 2.05, 0.12],
  [0.06, 2.16, 0.16],
  [0.22, 1.45, 0.62],
  [0.16, 1.02, 0.32],
];

const hashes = new Map();

for (const clip of manifest.clips) {
  if (clip.placeholder !== true) {
    console.log(`跳过正式文件 ${clip.glb}`);
    continue;
  }
  const destination = path.join(root, "public", clip.glb.replace(/^\//, ""));
  if (existsSync(destination) && !force) {
    console.log(`保留已有占位 ${clip.glb}`);
  } else {
    const bytes = await exportClip(clip);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, bytes);
    console.log(`写入 ${clip.glb} (${bytes.length} 字节)`);
  }
  const bytes = readFileSync(destination);
  await assertPlaceholder(bytes, clip.glb);
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hashes.has(hash)) {
    throw new Error(`${clip.glb} 与 ${hashes.get(hash)} 完全相同`);
  }
  hashes.set(hash, clip.glb);
}

console.log(`占位文件 ${hashes.size} 个，内容各不相同`);

function pose(phase, hips, chest, head, upperArmR, foreArmR, wristR, upperArmL, foreArmL, thighR, shinR, thighL, shinL) {
  return {
    phase,
    angles: {
      Hips: hips,
      Chest: chest,
      Head: head,
      UpperArmR: upperArmR,
      ForeArmR: foreArmR,
      WristR: wristR,
      UpperArmL: upperArmL,
      ForeArmL: foreArmL,
      ThighR: thighR,
      ShinR: shinR,
      ThighL: thighL,
      ShinL: shinL,
    },
  };
}

function clonePose(source, phase) {
  const angles = {};
  for (const [name, value] of Object.entries(source.angles)) angles[name] = [...value];
  return { phase, angles };
}

function keyframesFor(stroke, style) {
  const base = stroke === "serve" ? serve : stroke === "backhand" ? forehand.map(mirrorPose) : forehand;
  const times = (stroke === "serve" ? serveTimes : forehandTimes).map((time) => time * style.time);
  return {
    times,
    poses: base.map((item) => scalePose(item, style)),
  };
}

function mirrorPose(item) {
  const angles = {};
  for (const [name, value] of Object.entries(item.angles)) {
    angles[name] = [value[0], -value[1], -value[2]];
  }
  const rightArm = item.angles.UpperArmR;
  const rightFore = item.angles.ForeArmR;
  angles.UpperArmL = [rightArm[0] * 0.92, -rightArm[1] * 0.35, -rightArm[2] * 0.8];
  angles.ForeArmL = [rightFore[0] * 0.7, 0, 0];
  return { phase: item.phase, angles };
}

function scalePose(item, style) {
  const angles = {};
  for (const [name, value] of Object.entries(item.angles)) {
    angles[name] = value.map((degree) => degree * style.amp);
  }
  if (item.phase === "contact" || item.phase === "follow") angles.Chest[1] += style.twist;
  return angles;
}

async function exportClip(clip) {
  const style = styles[clip.playerId];
  if (!style) throw new Error(`没有占位体型：${clip.playerId}`);
  const scene = new THREE.Scene();
  scene.name = "PlaceholderScene";
  scene.userData = {
    placeholder: true,
    label: LABEL,
    playerId: clip.playerId,
    stroke: clip.stroke,
  };
  buildMannequin(scene, style.height, style.shirt);
  const scale = style.height / 1.8;
  addBall(scene, scale);
  const { times, poses } = keyframesFor(clip.stroke, style);
  const animation = clipFromPoses(times, poses);
  animation.tracks.push(ballTrack(times, ballPositions(clip.stroke, scale)));
  const exporter = new GLTFExporter();
  const result = await exporter.parseAsync(scene, { binary: true, animations: [animation] });
  if (!(result instanceof ArrayBuffer)) throw new Error(`${clip.glb} 没有导出成 glb`);
  return Buffer.from(result);
}

function clipFromPoses(times, poses) {
  const names = Object.keys(poses[0]);
  const tracks = names.map((name) => {
    const samples = poses.map((item) => item[name]);
    return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, quaternionValues(samples));
  });
  const clip = new THREE.AnimationClip("placeholder-not-astra", -1, tracks);
  clip.userData = { placeholder: true, label: LABEL };
  return clip;
}

function quaternionValues(samples) {
  const euler = new THREE.Euler();
  const quaternion = new THREE.Quaternion();
  let previous = null;
  const values = [];
  for (const [x, y, z] of samples) {
    euler.set(THREE.MathUtils.degToRad(x), THREE.MathUtils.degToRad(y), THREE.MathUtils.degToRad(z));
    quaternion.setFromEuler(euler);
    if (previous && previous.dot(quaternion) < 0) {
      quaternion.set(-quaternion.x, -quaternion.y, -quaternion.z, -quaternion.w);
    }
    previous = quaternion.clone();
    values.push(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  }
  return values;
}

function buildMannequin(scene, height, shirtHex) {
  const s = height / 1.8;
  const skin = material(0xe6c7a8);
  const shirt = material(shirtHex);
  const shorts = material(0x2c3338);
  const shoes = material(0x242824);
  const joint = material(0xd7b38f);
  const grip = material(0x6b4f3a);
  const frame = material(0xf4f4f4);
  const strings = material(0xfbfbfb);
  const eye = material(0x2a241f);

  const hips = pivot(scene, "Hips", 0, 0.94 * s, 0);
  hips.userData = { placeholder: true, label: LABEL };
  addSphere(hips, 0.12 * s, shorts, 0, 0.02 * s, 0);

  const chest = pivot(hips, "Chest", 0, 0.3 * s, 0);
  addCylinder(chest, 0.11 * s, 0.26 * s, shirt, -0.04 * s);
  addSphere(chest, 0.15 * s, shirt, 0, 0.05 * s, 0);

  const head = pivot(chest, "Head", 0, 0.26 * s, 0);
  addSphere(head, 0.115 * s, skin, 0, 0.1 * s, 0);
  addSphere(head, 0.015 * s, eye, -0.04 * s, 0.125 * s, 0.09 * s);
  addSphere(head, 0.015 * s, eye, 0.04 * s, 0.125 * s, 0.09 * s);
  addSphere(head, 0.02 * s, skin, 0, 0.08 * s, 0.125 * s);

  addArm(chest, "R", s, shirt, joint, skin, grip, frame, strings);
  addArm(chest, "L", s, shirt, joint, skin, grip, frame, strings);
  addLeg(hips, "R", s, shorts, joint, skin, shoes);
  addLeg(hips, "L", s, shorts, joint, skin, shoes);
}

function addArm(chest, side, s, shirt, joint, skin, grip, frame, strings) {
  const sign = side === "R" ? -1 : 1;
  const shoulder = pivot(chest, `Shoulder${side}`, sign * 0.2 * s, 0.08 * s, 0);
  addSphere(shoulder, 0.046 * s, joint, 0, 0, 0);
  const upper = pivot(shoulder, `UpperArm${side}`, 0, 0, 0);
  addCylinder(upper, 0.042 * s, 0.28 * s, shirt, -0.14 * s);
  const fore = pivot(upper, `ForeArm${side}`, 0, -0.28 * s, 0);
  addSphere(fore, 0.04 * s, joint, 0, 0, 0);
  addCylinder(fore, 0.034 * s, 0.24 * s, skin, -0.12 * s);
  const wrist = pivot(fore, `Wrist${side}`, 0, -0.24 * s, 0);
  addSphere(wrist, 0.032 * s, skin, 0, -0.02 * s, 0);
  if (side === "R") addRacket(wrist, s, grip, frame, strings);
}

function ballPositions(stroke, scale) {
  const source = stroke === "serve" ? serveBall : stroke === "backhand" ? forehandBall.map(([x, y, z]) => [-x, y, z]) : forehandBall;
  return source.map(([x, y, z]) => [x * scale, y * scale, z * scale]);
}

function ballTrack(times, positions) {
  const values = [];
  for (const [x, y, z] of positions) values.push(x, y, z);
  return new THREE.VectorKeyframeTrack("Ball.position", times, values);
}

function addBall(scene, scale) {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.034 * scale, 16, 12), material(0xd6e04a));
  ball.name = "Ball";
  scene.add(ball);
}

function addRacket(wrist, s, grip, frame, strings) {
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014 * s, 0.016 * s, 0.32 * s, 10), grip);
  handle.position.y = -0.2 * s;
  wrist.add(handle);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.15 * s, 0.012 * s, 8, 22), frame);
  hoop.position.y = -0.48 * s;
  wrist.add(hoop);
  const bed = new THREE.Mesh(new THREE.CircleGeometry(0.132 * s, 22), strings);
  bed.position.set(0, -0.48 * s, 0.002 * s);
  wrist.add(bed);
}

function addLeg(hips, side, s, shorts, joint, skin, shoes) {
  const sign = side === "R" ? -1 : 1;
  const thigh = pivot(hips, `Thigh${side}`, sign * 0.1 * s, -0.02 * s, 0);
  addSphere(thigh, 0.055 * s, joint, 0, 0, 0);
  addCylinder(thigh, 0.055 * s, 0.4 * s, shorts, -0.2 * s);
  const shin = pivot(thigh, `Shin${side}`, 0, -0.4 * s, 0);
  addSphere(shin, 0.046 * s, joint, 0, 0, 0);
  addCylinder(shin, 0.042 * s, 0.38 * s, skin, -0.19 * s);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09 * s, 0.045 * s, 0.2 * s), shoes);
  foot.position.set(0, -0.4 * s, 0.045 * s);
  shin.add(foot);
}

function pivot(parent, name, x, y, z) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

function addSphere(parent, radius, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 14), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

function addCylinder(parent, radius, length, material, y) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.94, length, 12), material);
  mesh.position.y = y;
  parent.add(mesh);
}

function material(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0.02 });
}

async function assertPlaceholder(bytes, label) {
  const text = bytes.toString("utf8");
  if (!text.includes(LABEL) || !text.includes("placeholder-not-astra")) {
    throw new Error(`${label} 缺少占位标记`);
  }
  if (text.includes("Astra 三维动画")) throw new Error(`${label} 被写成了 Astra 结果`);
  const gltf = await parseGltf(bytes);
  const clip = gltf.animations[0];
  if (!clip || !(clip.duration > 0.8)) throw new Error(`${label} 没有可播放动画`);
  const arm = gltf.scene.getObjectByName("UpperArmR");
  if (!arm) throw new Error(`${label} 缺少右臂`);
  if (!gltf.scene.getObjectByName("Ball")) throw new Error(`${label} 缺少球`);
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const action = mixer.clipAction(clip);
  action.play();
  mixer.setTime(0);
  const start = arm.quaternion.clone();
  mixer.setTime(clip.duration * 0.45);
  const moved = start.angleTo(arm.quaternion);
  if (moved < 0.35) throw new Error(`${label} 手臂几乎没有动 (${moved.toFixed(3)} rad)`);
}

function parseGltf(bytes) {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "", resolve, reject);
  });
}
