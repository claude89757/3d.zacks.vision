import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { buildManifest, players, releasedPlayerIds } from "./roster.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 4180;
const base = `http://127.0.0.1:${port}`;
// 截图输出目录：默认写到仓库内的 .verify/（已忽略），可用 VERIFY_SHOTS_DIR 覆盖。
const shots = process.env.VERIFY_SHOTS_DIR || path.join(root, ".verify");
const chrome = process.env.CHROME_PATH || ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((candidate) => existsSync(candidate)) || "/usr/bin/google-chrome";

mkdirSync(shots, { recursive: true });
const checks = [];

function check(name, ok, detail = "") {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "通过" : "失败"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) throw new Error(`${name}${detail ? `: ${detail}` : ""}`);
}

const execFileAsync = promisify(execFile);
await execFileAsync("npm", ["run", "build"], { cwd: root, stdio: "inherit" });

const preview = spawn(
  process.execPath,
  [path.join(root, "node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
  { cwd: root, stdio: ["ignore", "pipe", "pipe"] },
);

let previewLog = "";
preview.stdout.on("data", (chunk) => {
  previewLog += chunk.toString();
});
preview.stderr.on("data", (chunk) => {
  previewLog += chunk.toString();
});

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    executablePath: chrome,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  await run(browser);
  console.log(`\n全部 ${checks.length} 项检查通过`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (previewLog.trim()) console.error(previewLog.slice(-2000));
  process.exitCode = 1;
} finally {
  await browser?.close();
  preview.kill("SIGTERM");
}

async function waitForServer() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(base);
      if (response.ok) return;
    } catch {
      // preview 还没监听端口
    }
    await delay(200);
  }
  throw new Error("预览服务没有在限定时间内启动");
}

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-testid=viewport] canvas", { timeout: 15000 });
  await page.waitForFunction(() => {
    const button = document.querySelector("[data-testid=play-toggle]");
    return button instanceof HTMLButtonElement && button.disabled === false;
  });
  const homeTitle = await page.getByTestId("viewer-title").innerText();
  check("首页直接是全屏查看器", (await page.locator("[data-testid=clip-link]").count()) === 0 && homeTitle.includes("兹维列夫"), homeTitle);
  check("默认兹维列夫正手", homeTitle.includes("兹维列夫") && homeTitle.includes("正手"), homeTitle);
  check("画面铺满视口", await fillsViewport(page));
  const playerButtons = await page.locator("[data-testid=player-switch] button").count();
  check("界面球员数与 releasedPlayerIds 一致", playerButtons === releasedPlayerIds.length, `期望 ${releasedPlayerIds.length}，实际 ${playerButtons}`);
  for (const player of players.filter((item) => !releasedPlayerIds.includes(item.id))) {
    check(`未发布的${player.id} 不出现在界面`, (await page.locator(`[data-testid=player-${player.id}]`).count()) === 0);
  }
  await page.screenshot({ path: path.join(shots, "tennis-home-fullscreen.png") });

  await page.getByTestId("player-rybakina").click();
  await page.waitForFunction(() => (document.querySelector("[data-testid=viewer-title]")?.textContent ?? "").includes("莱巴金娜"));
  await page.getByTestId("stroke-backhand").click();
  await page.waitForFunction(() => {
    const title = document.querySelector("[data-testid=viewer-title]")?.textContent ?? "";
    return title.includes("莱巴金娜") && title.includes("反手");
  });
  await page.waitForSelector("[data-testid=viewport] canvas");
  check(
    "画面上切换到莱巴金娜反手",
    page.url().includes("/rybakina/backhand") && (await page.locator("[data-testid=clip-link]").count()) === 0,
    page.url(),
  );
  await page.screenshot({ path: path.join(shots, "tennis-rybakina.png") });

  // 以实际发布的 manifest 为准：placeholder 为 false 的动作应显示正式模型状态。
  const published = JSON.parse(readFileSync(path.join(root, "public/models/manifest.json"), "utf8")).clips;
  const clips = buildManifest().clips;
  check("动作数等于已发布球员数 × 3", clips.length === releasedPlayerIds.length * 3, `实际 ${clips.length}`);
  for (const clip of clips) {
    await page.goto(`${base}/${clip.playerId}/${clip.stroke}`, { waitUntil: "networkidle" });
    await page.waitForSelector("[data-testid=viewport] canvas", { timeout: 45000 });
    await page.waitForFunction(() => {
      const button = document.querySelector("[data-testid=play-toggle]");
      return button instanceof HTMLButtonElement && button.disabled === false;
    });
    // 角标样式是大写（text-transform: uppercase），比较时不区分大小写。
    const body = await page.locator("body").innerText();
    const entry = published.find((item) => item.playerId === clip.playerId && item.stroke === clip.stroke);
    const real = entry ? entry.placeholder === false : false;
    // source 为 unspecified 的正式模型不显示角标。
    const bannerCount = await page.getByTestId("status-banner").count();
    const banner = bannerCount > 0 ? (await page.getByTestId("status-banner").innerText()).toLowerCase() : "";
    const unspecified = real && entry.source === "unspecified";
    check(
      `${clip.playerId} ${clip.stroke} 可进入`,
      unspecified
        ? bannerCount === 0 && !body.includes("占位，非 Astra 重建") && !body.includes("尚未完成")
        : real
          ? banner.includes("astra") && !body.includes("占位，非 Astra 重建") && !body.includes("尚未完成")
          : banner.includes("占位，非 astra 重建") && !body.includes("Astra 三维动画") && !body.includes("尚未完成"),
      banner || "(无角标)",
    );
    await page.screenshot({ path: path.join(shots, `tennis-${clip.playerId}-${clip.stroke}.png`) });
  }

  await page.goto(`${base}/zverev/forehand`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-testid=viewport] canvas");
  const canvas = page.locator("[data-testid=viewport] canvas");
  await page.waitForFunction(() => {
    const node = document.querySelector("[data-testid=viewport] canvas");
    return node instanceof HTMLCanvasElement && node.dataset.camera && node.dataset.distance && node.dataset.target;
  });

  const before = await readCamera(canvas);
  const box = await page.getByTestId("viewport").boundingBox();
  if (!box) throw new Error("视口没有尺寸");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 140, cy + 20, { steps: 8 });
  await page.mouse.up();
  await delay(200);
  const rotated = await readCamera(canvas);
  check("拖动旋转", rotated.camera !== before.camera, `${before.camera} -> ${rotated.camera}`);

  const distanceBefore = rotated.distance;
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -240);
  await delay(250);
  const zoomed = await readCamera(canvas);
  check("滚轮缩放", Math.abs(zoomed.distance - distanceBefore) > 0.05, `${distanceBefore} -> ${zoomed.distance}`);

  const targetBefore = zoomed.target;
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(cx + 90, cy + 40, { steps: 6 });
  await page.mouse.up({ button: "right" });
  await delay(200);
  const panned = await readCamera(canvas);
  check("右键平移", panned.target !== targetBefore, `${targetBefore} -> ${panned.target}`);

  await page.getByTestId("preset-top").click();
  await delay(200);
  const top = await readCamera(canvas);
  const [topX, topY, topZ] = top.camera.split(",").map(Number);
  check("顶部视角", topY > Math.abs(topX) && topY > Math.abs(topZ), top.camera);

  await page.getByTestId("preset-back").click();
  await delay(200);
  const back = await readCamera(canvas);
  const backZ = Number(back.camera.split(",")[2]);
  const targetZ = Number(back.target.split(",")[2]);
  check("背面视角", backZ < targetZ, back.camera);

  await page.getByTestId("preset-side").click();
  await delay(200);
  const side = await readCamera(canvas);
  check("侧面视角", side.camera !== back.camera, side.camera);
  await page.screenshot({ path: path.join(shots, "tennis-viewer-side.png") });

  await page.getByTestId("preset-front").click();
  await delay(200);
  const front = await readCamera(canvas);
  check("正面视角", Number(front.camera.split(",")[2]) > Number(front.target.split(",")[2]), front.camera);

  await page.getByTestId("preset-original").click();
  await delay(200);
  const original = await readCamera(canvas);
  check("原机位", original.camera !== front.camera, original.camera);

  const timeAtRest = await readTime(page);
  await page.getByTestId("play-toggle").click();
  // 软件渲染较慢时动画推进也慢，最多等 5 秒，直到前进超过 0.2 秒。
  let timePlaying = await readTime(page);
  const playDeadline = Date.now() + 5000;
  while (timePlaying <= timeAtRest + 0.2 && Date.now() < playDeadline) {
    await delay(150);
    timePlaying = await readTime(page);
  }
  check("播放前进", timePlaying > timeAtRest + 0.2, `${timeAtRest} -> ${timePlaying}`);
  await page.getByTestId("play-toggle").click();
  const timePaused = await readTime(page);
  await delay(400);
  const timeHeld = await readTime(page);
  check("暂停停住", Math.abs(timeHeld - timePaused) < 0.05, `${timePaused} -> ${timeHeld}`);

  await page.getByTestId("frame-next").click();
  await delay(150);
  const stepped = await readTime(page);
  check("下一帧", stepped > timeHeld + 0.01 && stepped <= timeHeld + 1 / 30 + 0.02, `${timeHeld} -> ${stepped}`);
  await page.getByTestId("frame-prev").click();
  await delay(150);
  const steppedBack = await readTime(page);
  check("上一帧", steppedBack < stepped - 0.01, `${stepped} -> ${steppedBack}`);

  const duration = Number(await page.getByTestId("timeline").getAttribute("data-duration"));
  const targetTime = duration * 0.5;
  await page.getByTestId("timeline").evaluate((element, value) => {
    element.value = String(value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, targetTime);
  await delay(200);
  const scrubbed = await readTime(page);
  check("时间轴拖动", Math.abs(scrubbed - targetTime) < 0.08, `期望 ${targetTime.toFixed(3)} 实际 ${scrubbed.toFixed(3)}`);
  await page.screenshot({ path: path.join(shots, "tennis-viewer-forehand.png") });

  await page.getByTestId("speed-2").click();
  check("二倍速按钮", (await page.getByTestId("speed-2").getAttribute("aria-pressed")) === "true");
  await page.getByTestId("timeline").evaluate((element) => {
    element.value = "0.12";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await delay(150);
  const beforeFast = await readTime(page);
  await page.getByTestId("play-toggle").click();
  // 同样按动画时间等待，避免软件渲染慢时误判。
  let afterFast = await readTime(page);
  const fastDeadline = Date.now() + 5000;
  while (afterFast < beforeFast + 0.45 && Date.now() < fastDeadline) {
    await delay(100);
    afterFast = await readTime(page);
  }
  await page.getByTestId("play-toggle").click();
  check(
    "二倍速播放",
    afterFast >= beforeFast + 0.45 && afterFast < beforeFast + 1.4,
    `${beforeFast.toFixed(3)} -> ${afterFast.toFixed(3)}`,
  );

  await page.getByTestId("speed-1").click();
  await page.getByTestId("timeline").evaluate((element) => {
    element.value = "0.2";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await delay(120);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const beforeKey = await readTime(page);
  await page.keyboard.press("ArrowRight");
  await delay(120);
  const afterKey = await readTime(page);
  check("方向键逐帧", afterKey > beforeKey + 0.02 && afterKey < beforeKey + 0.08, `${beforeKey} -> ${afterKey}`);
  await page.keyboard.press("Space");
  let afterSpace = await readTime(page);
  const spaceDeadline = Date.now() + 5000;
  while (afterSpace <= afterKey + 0.1 && Date.now() < spaceDeadline) {
    await delay(100);
    afterSpace = await readTime(page);
  }
  check("空格播放", afterSpace > afterKey + 0.1, `${afterKey} -> ${afterSpace}`);
  await page.keyboard.press("Space");

  await page.goto(`${base}/rybakina/backhand`, { waitUntil: "networkidle" });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("[data-testid=viewport] canvas");
  check("直接打开深链接", (await page.getByTestId("viewer-title").innerText()).includes("莱巴金娜"));

  const missingContext = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const missingPage = await missingContext.newPage();
  await missingPage.route("**/models/zverev/forehand.glb*", (route) => route.fulfill({ status: 404, body: "" }));
  await missingPage.goto(`${base}/zverev/forehand`, { waitUntil: "networkidle" });
  await missingPage.waitForSelector("[data-testid=missing-state]");
  const missingText = await missingPage.locator("body").innerText();
  const canvasCount = await missingPage.locator("[data-testid=viewport] canvas").count();
  check("缺失 glb 显示尚未完成", missingText.includes("尚未完成") && canvasCount === 0 && !missingText.includes("Astra 三维动画"));
  await missingPage.screenshot({ path: path.join(shots, "tennis-missing.png") });
  await missingContext.close();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-testid=viewport] canvas");
  const homeOverflow = await overflow(page);
  check("手机首页不横向溢出", homeOverflow <= 1, `溢出 ${homeOverflow}px`);
  check("手机画面铺满视口", await fillsViewport(page));
  await page.screenshot({ path: path.join(shots, "tennis-mobile-fullscreen.png") });
  check("页面没有脚本异常", pageErrors.length === 0, pageErrors.join(" | "));
}

async function readCamera(canvas) {
  return {
    camera: (await canvas.getAttribute("data-camera")) ?? "",
    distance: Number(await canvas.getAttribute("data-distance")),
    target: (await canvas.getAttribute("data-target")) ?? "",
  };
}

async function readTime(page) {
  return Number(await page.getByTestId("time-readout").getAttribute("data-time"));
}

async function fillsViewport(page) {
  const box = await page.getByTestId("viewport").boundingBox();
  const size = page.viewportSize();
  if (!box || !size) return false;
  return box.width >= size.width - 1 && box.height >= size.height - 1;
}

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
