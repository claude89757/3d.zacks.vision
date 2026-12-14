import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { shouldHideNodeName } from "../src/viewer/isolateSubject.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function expectHide(name, hidden) {
  const actual = shouldHideNodeName(name);
  if (actual !== hidden) {
    failures.push(`${JSON.stringify(name)} 应${hidden ? "隐藏" : "保留"}，实际${actual ? "隐藏" : "保留"}`);
  }
}

for (const name of [
  "Court shoes",
  "Court_shoes",
  "Court shorts",
  "Court_shorts",
  "Crew socks",
  "Jersey",
  "Compression sleeves",
  "Headband",
  "Skin",
  "Ball",
  "Racket",
  "Hairnet",
]) {
  expectHide(name, false);
}

for (const name of [
  "Court",
  "Tennis Court",
  "CourtMesh",
  "court_ground",
  "hardcourt",
  "Ground",
  "TennisNet",
  "Audience",
  "Billboard",
  "Environment",
  "Sky",
  "球场",
  "地面",
  "球网",
  "观众",
  "广告",
]) {
  expectHide(name, true);
}

const forehand = path.join(root, "public/models/zverev/forehand.glb");
const buf = readFileSync(forehand);
const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
const shoe = (json.nodes ?? []).find((node) => node.name === "Court shoes");
if (!shoe) failures.push("兹维列夫正手里找不到 Court shoes");
else if (shouldHideNodeName(shoe.name)) failures.push("兹维列夫正手的 Court shoes 被隐藏规则去掉了");

if (failures.length > 0) {
  for (const failure of failures) console.error(failure);
  process.exit(1);
}

console.log("隐藏规则通过：服装和鞋不会因为名字里有 court 被去掉");
