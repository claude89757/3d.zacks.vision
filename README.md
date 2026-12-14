# 网球三维动作 · 3d.zacks.vision

线上站点：<https://3d.zacks.vision>

这是一个静态的全屏三维动作查看器，用 Vite + React + Three.js 播放由球员视频重建的 glb 动作模型。目前收录 2026-12-14 的男单第一兹维列夫（Alexander Zverev）和女单第一莱巴金娜（Elena Rybakina），各有正手、反手、发球，共 6 段，并可以对照查看对应的原版视频。

我们希望把它做成一个开放项目：欢迎更多开发者帮忙加入更多球员的三维动作模型，一起持续迭代。辛纳、阿尔卡拉斯、安德烈耶娃、萨巴伦卡的姓名和排名已经留在 `scripts/roster.mjs` 的 `players` 里，加入时把 id 放进 `releasedPlayerIds` 并补上 glb 即可。

> **English summary** — A static full-screen 3D viewer for professional tennis strokes (forehand, backhand, serve), built with Vite, React and Three.js. Contributions adding 3D motion models for more players are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Code is MIT-licensed; player videos and derived 3D models are **not** covered by MIT, see [ASSETS.md](ASSETS.md).

## 本地运行

需要 Node.js 20 或更高版本。

```bash
npm ci        # 或 npm install
npm run dev
```

浏览器打开 http://localhost:5173 。

生产构建和本地预览：

```bash
npm run build
npm run preview
```

预览地址是 http://127.0.0.1:4173 。`npm run build` 会先运行 `npm run check` 检查目录，再做类型检查和打包，产物在 `dist/`。

交互检查（需要本机有 Google Chrome，可用 `CHROME_PATH` 指定路径）：

```bash
npm run verify
```

检查截图默认写到 `.verify/`（不纳入版本库），可用 `VERIFY_SHOTS_DIR` 改到其他目录。

## 浏览

打开 `/` 就是全屏画面，默认兹维列夫的正手。球员和击球在画面上的浮层里切换，地址是 `/<player-id>/<stroke>`，例如 `/rybakina/serve`。点击「原版视频」可以查看这一段动作对应的原片。

画面里只保留人物、球拍和球。查看器不画球场、标线或地面；如果 glb 里带了球场、球网或场馆道具，加载时会按名称和过大的薄片隐藏，动画曲线不改。

- 拖动旋转，滚轮或双指缩放，右键或双指平移
- 正面、侧面、背面、顶部、自由旋转
- 播放、暂停、倍速（0.25× 到 2×）
- 拖动时间轴，或用上一帧 / 下一帧停在某一帧。空格播放或暂停，左右方向键逐帧

播放时动画循环。暂停或逐帧时画面停住。占位模型角标写着「占位，非 Astra 重建」。

## 目录结构

```text
src/                     查看器前端代码
public/models/           manifest.json 与各球员的 glb
public/videos/           各段动作对应的原版视频与封面
public/_redirects        Cloudflare Pages 的 SPA 回退规则
scripts/roster.mjs       球员名册与已发布球员列表
scripts/check-*.mjs      npm run check 使用的检查
scripts/generate-placeholders.mjs   生成占位 glb
scripts/verify-interactions.mjs     浏览器交互检查
```

## 放入 glb

目录文件是 `public/models/manifest.json`，站点运行时读取 `/models/manifest.json`。每条至少包含球员中文名、英文名、性别、排名、击球、glb 路径，另外还有 `placeholder`、`source` 和可选的 `revision`。

文件必须放在：

```text
public/models/<player-id>/<stroke>.glb
```

构建后对应网址 `/models/<player-id>/<stroke>.glb`。

当前 player-id：`zverev` 兹维列夫、`rybakina` 莱巴金娜。

stroke：`forehand` 正手、`backhand` 反手、`serve` 发球。

例如莱巴金娜的发球是 `public/models/rybakina/serve.glb`，页面地址是 `/rybakina/serve`。

替换成正式文件时：

1. 把 glb 放到上表对应路径，覆盖占位文件。
2. 把该条的 `placeholder` 改成 `false`。
3. 如果这是 Astra 结果，把 `source` 改成 `"astra"`。来源未标明就用 `"unspecified"`。
4. 把 `revision` 加 1。查看页会用 `?v=` 避开旧缓存。

`placeholder: true` 不能和 `source: "astra"` 同时出现。占位文件内部带有「占位，非 Astra 重建」标记；只要标记还在，页面就会继续把它当成占位，即使目录被改错。

某个 glb 不存在时，全屏画面显示「尚未完成」，不会用别的模型顶上。

查看器播放 glb 里的第一段动画，并把人物居中取景。模型若附带摄像机，自由旋转使用它。

重新生成占位（不会覆盖 `placeholder: false` 的文件）：

```bash
npm run generate:placeholders
npm run generate:placeholders -- --force
```

`--force` 会重写仍标记为占位的 glb。占位生成脚本目前只内置了名册中最初几位球员的体型参数；新球员请直接提交正式 glb。

`npm run check` 核对目录与名册是否一致、路径和占位标记是否正确。`npm run check -- --require-files` 会在文件缺失时失败。

## 新增一位球员

以新增「辛纳」(`sinner`) 为例：

1. **名册**：在 `scripts/roster.mjs` 的 `players` 里确认或新增该球员：
   ```js
   { id: "sinner", nameZh: "辛纳", nameEn: "Jannik Sinner", gender: "men", rank: 2 }
   ```
   `id` 只用小写字母、数字和连字符，作为目录名和网址的一部分。
2. **发布列表**：把 `"sinner"` 加进同一文件的 `releasedPlayerIds`。只有在这个列表里的球员会出现在界面上。
3. **模型文件**：把三段 glb 放到
   ```text
   public/models/sinner/forehand.glb
   public/models/sinner/backhand.glb
   public/models/sinner/serve.glb
   ```
4. **manifest**：在 `public/models/manifest.json` 的 `clips` 里为三个动作各加一条，字段与现有条目一致，例如：
   ```json
   {
     "playerId": "sinner",
     "nameZh": "辛纳",
     "nameEn": "Jannik Sinner",
     "gender": "men",
     "rank": 2,
     "stroke": "forehand",
     "strokeZh": "正手",
     "glb": "/models/sinner/forehand.glb",
     "placeholder": false,
     "source": "unspecified",
     "revision": 1
   }
   ```
   `clips` 的顺序要与 `releasedPlayerIds` 的顺序一致，每位球员依次是正手、反手、发球。
5. **原版视频（可选）**：如果提供对照原片，放到 `public/videos/sinner/<stroke>.mp4`，封面放到 `public/videos/sinner/<stroke>.jpg`。注意素材版权，见 [ASSETS.md](ASSETS.md)。
6. **检查**：运行 `npm run check` 和 `npm run build`，两者都应通过。

更完整的贡献流程见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 素材从哪里拿

项目方整理了一批球员动作视频，放在谷歌硬盘文件夹「网球职业动作素材」：

- 总文件夹：<https://drive.google.com/drive/folders/1oQ4WCsECpPoanNIXAU4GT2p0st9PMAPf>
- 子文件夹「交付_现代前十」：<https://drive.google.com/drive/folders/1twj4CVa87EEeP1aKjLjW3MxpMtTvnnLM>
- 子文件夹「扩充_现代选手」：在总文件夹内

**注意：这些文件夹目前尚未公开分享，上面的链接要等维护者开放分享后才能访问。** 在此之前如需素材，请先通过 issue 联系维护者。

素材的版权说明见 [ASSETS.md](ASSETS.md)。

## 参与贡献

欢迎提交新球员模型、替换更准确的模型、修复查看器问题或改进文档。请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，新增球员可以先用 [issue 模板](.github/ISSUE_TEMPLATE/new-player.md) 登记。

## 部署到 Cloudflare

站点只做静态文件，部署在维护者自己的 Cloudflare 账号，域名为 `3d.zacks.vision`。本仓库不包含部署密钥。

1. 在本机运行 `npm run build`。
2. 打开 Cloudflare 控制台 → Workers & Pages → Create → Pages → Upload assets，上传 `dist` 目录里的文件。
3. 进入该 Pages 项目 → Custom domains，添加 `3d.zacks.vision`。
4. 如果 `zacks.vision` 已经在同一个 Cloudflare 账号里，添加自定义域时会写好 DNS。如果不在，把子域 CNAME 到 Pages 给出的 `*.pages.dev` 主机名。

也可以在已经登录 Wrangler 的机器上执行：

```bash
npx wrangler pages deploy dist --project-name tennis-3d
```

然后仍要在控制台把自定义域设为 `3d.zacks.vision`。

`public/_redirects` 会随构建进入 `dist/`。Cloudflare Pages 会先匹配真实文件，其余路径回退到 `index.html`，因此直接打开 `/rybakina/forehand` 也能进查看页。旧地址 `/view/zverev/forehand` 会转到新地址。

替换同名 glb 之后如果还看到旧模型，把 manifest 里的 `revision` 加 1，重新构建并部署。

## 许可证

- 代码：[MIT](LICENSE)，Copyright (c) 2026 Zengtian Xie。
- 球员视频和由其生成的三维模型：不适用 MIT，版权归原视频权利人，仅作为动作研究参考提供。详见 [ASSETS.md](ASSETS.md)。
