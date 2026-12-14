import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildManifest, players, releasedPlayerIds, strokes } from "./roster.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireFiles = process.argv.includes("--require-files");
const expected = buildManifest();
const failures = [];
let present = 0;
let missing = 0;

function fail(message) {
  failures.push(message);
}

const manifestPath = path.join(root, "public/models/manifest.json");
let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
} catch (error) {
  console.error(`无法读取 manifest：${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

if (manifest.rankingDate !== expected.rankingDate) {
  fail(`rankingDate 应为 ${expected.rankingDate}`);
}
if (typeof manifest.note !== "string" || manifest.note.length < 8) {
  fail("note 需要说明占位与缺失文件");
}
if (!Array.isArray(manifest.clips)) {
  fail("clips 必须是数组");
  finish();
}

if (manifest.clips.length !== expected.clips.length) {
  fail(`应有 ${expected.clips.length} 个动作，实际 ${manifest.clips.length} 个`);
}

manifest.clips.forEach((clip, index) => {
  const spec = expected.clips[index];
  if (!spec) return;
  const where = `第 ${index + 1} 条`;
  for (const key of ["playerId", "nameZh", "nameEn", "gender", "rank", "stroke", "strokeZh", "glb"]) {
    if (clip[key] !== spec[key]) fail(`${where} 的 ${key} 应为 ${spec[key]}，实际 ${clip[key]}`);
  }
  if (typeof clip.placeholder !== "boolean") fail(`${where} 缺少布尔 placeholder`);
  if (!["placeholder", "astra", "unspecified"].includes(clip.source)) {
    fail(`${where} 的 source 不合法`);
  }
  if (clip.placeholder && clip.source === "astra") {
    fail(`${where} 仍是占位，不能把 source 标成 astra`);
  }
  if (clip.source === "placeholder" && clip.placeholder !== true) {
    fail(`${where} 的 source 为 placeholder 时，placeholder 必须为 true`);
  }
  if (clip.source === "astra" && clip.placeholder !== false) {
    fail(`${where} 标成 Astra 时，placeholder 必须为 false`);
  }
  if (clip.revision != null && (!Number.isInteger(clip.revision) || clip.revision < 1)) {
    fail(`${where} 的 revision 必须是正整数`);
  }
  const filePath = path.join(root, "public", String(clip.glb ?? "").replace(/^\//, ""));
  let bytes;
  try {
    bytes = readFileSync(filePath);
  } catch {
    missing += 1;
    if (requireFiles) fail(`${where} 缺少文件 ${clip.glb}`);
    return;
  }
  present += 1;
  if (bytes.subarray(0, 4).toString("utf8") !== "glTF") fail(`${clip.glb} 不是 glb`);
  const jsonText = readGlbJson(bytes, clip.glb);
  const marked = jsonText.includes("占位，非 Astra 重建") || jsonText.includes("placeholder-not-astra");
  if (clip.placeholder && !marked) fail(`${clip.glb} 在目录里是占位，文件里却没有占位标记`);
  if (!clip.placeholder && marked) fail(`${clip.glb} 已不是占位，文件里仍有占位标记`);
  if (clip.placeholder && jsonText.includes("Astra 三维动画")) {
    fail(`${clip.glb} 是占位文件，不应写成 Astra 三维动画`);
  }
  if (!releasedPlayerIds.includes(clip.playerId)) {
    fail(`${clip.playerId} 还不是第一版人物，不要放进目录`);
  }
  if (clip.placeholder && !jsonText.includes("Ball")) {
    fail(`${clip.glb} 占位动画里应该有球`);
  }
});

const redirects = readFileSync(path.join(root, "public/_redirects"), "utf8");
if (!redirects.includes("/index.html") || !redirects.includes("200")) {
  fail("public/_redirects 需要把未知路径回退到 /index.html");
}

// 名册可以随新球员扩充，这里只检查结构是否自洽，不限定人数。
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const seenIds = new Set();
for (const player of players) {
  if (!idPattern.test(String(player.id ?? ""))) fail(`球员 id ${player.id} 只能用小写字母、数字和连字符`);
  if (seenIds.has(player.id)) fail(`球员 id ${player.id} 重复`);
  seenIds.add(player.id);
  if (!["men", "women"].includes(player.gender)) fail(`${player.id} 的 gender 应为 men 或 women`);
  if (typeof player.nameZh !== "string" || !player.nameZh || typeof player.nameEn !== "string" || !player.nameEn) {
    fail(`${player.id} 缺少中文名或英文名`);
  }
  if (!Number.isInteger(player.rank) || player.rank < 1) fail(`${player.id} 的 rank 必须是正整数`);
}
if (new Set(releasedPlayerIds).size !== releasedPlayerIds.length) fail("releasedPlayerIds 有重复");
if (releasedPlayerIds.length === 0) fail("releasedPlayerIds 不能为空");
if (strokes.length !== 3 || strokes.map((s) => s.id).join(",") !== "forehand,backhand,serve") {
  fail("strokes 应为 forehand、backhand、serve 三项");
}

finish();

function finish() {
  console.log(`目录 ${expected.clips.length} 条，glb 已有 ${present}，缺失 ${missing}`);
  if (failures.length > 0) {
    for (const message of failures) console.error(`- ${message}`);
    process.exit(1);
  }
}

function readGlbJson(bytes, label) {
  if (bytes.length < 20) {
    fail(`${label} 过小`);
    return "";
  }
  const length = bytes.readUInt32LE(12);
  const type = bytes.readUInt32LE(16);
  if (type !== 0x4e4f534a) {
    fail(`${label} 缺少 JSON 块`);
    return "";
  }
  return bytes.subarray(20, 20 + length).toString("utf8");
}
