# 贡献指南

感谢你愿意参与网球三维动作项目。最需要的贡献是：**为更多球员制作三维动作模型（glb）**，以及改进现有模型的准确性。修复查看器问题、改进文档同样欢迎。

## 流程

1. 先开一个 issue 说明你想做的事。新增球员请使用「新增球员」模板，避免多人重复做同一位球员。
2. Fork 本仓库，从默认分支新建一个分支，例如 `player/sinner` 或 `fix/mobile-layout`。
3. 本地运行：
   ```bash
   npm ci
   npm run dev
   ```
4. 完成修改后，在本地确认：
   ```bash
   npm run check
   npm run build
   ```
   两条命令都必须通过。有 Google Chrome 时，建议再运行 `npm run verify` 做交互检查。
5. 提交 Pull Request，说明改动内容；涉及新素材时写明素材来源。

## 新增一位球员需要提交什么

- `scripts/roster.mjs`
  - `players` 中有该球员的 `{ id, nameZh, nameEn, gender, rank }`；
  - `releasedPlayerIds` 中加入该球员的 `id`。
- `public/models/<player-id>/<stroke>.glb`：`forehand`、`backhand`、`serve` 三个文件。
- `public/models/manifest.json`：三个动作各一条记录，`placeholder: false`，`source` 为 `"astra"` 或 `"unspecified"`，`revision` 从 1 开始。
- 可选：`public/videos/<player-id>/<stroke>.mp4` 与 `public/videos/<player-id>/<stroke>.jpg`（对照用的原版视频和封面）。
- PR 描述中注明每段模型所用参考视频的来源链接。

步骤细节见 README 的「新增一位球员」。

## 替换或优化已有模型

- 用新 glb 覆盖 `public/models/<player-id>/<stroke>.glb`。
- 把 manifest 中对应条目的 `revision` 加 1，避免浏览器继续使用旧缓存。
- 如果原来是占位模型，把 `placeholder` 改为 `false`，并正确填写 `source`。
- 在 PR 中说明改进了什么（例如动作阶段、球拍、脚步），最好附上截图或与原视频的对比。

## 命名约定

| 项目 | 约定 | 示例 |
| --- | --- | --- |
| 球员 id | 小写英文字母、数字、连字符；通常用姓氏的英文拼写 | `zverev`、`rybakina` |
| 动作 id | 固定为 `forehand`、`backhand`、`serve` | — |
| 模型路径 | `public/models/<player-id>/<stroke>.glb` | `public/models/zverev/serve.glb` |
| 原版视频 | `public/videos/<player-id>/<stroke>.mp4` | `public/videos/rybakina/backhand.mp4` |
| 视频封面 | `public/videos/<player-id>/<stroke>.jpg` | `public/videos/rybakina/backhand.jpg` |
| 性别 | `men` 或 `women` | — |

## 模型要求

- glTF 2.0 二进制（`.glb`），第一段动画就是要播放的动作。
- 只包含人物、球拍和球；如果带有球场、球网或场馆道具，查看器会尽量隐藏，但仍建议导出时去掉。
- 单位为米，人物比例接近真实身高。
- 尽量控制文件体积，便于网页加载。

## 素材使用注意

- 参考视频大多来自第三方公开发布的比赛、教学或慢动作视频，版权归原权利人。
- 请只把素材用于研究、学习网球动作和改进本项目，不要商用，也不要在本项目之外重新分发。
- 不要提交你没有权利使用的素材；提交时注明来源链接。
- 代码采用 MIT 许可证；视频和由其生成的三维模型不受 MIT 覆盖。详见 [ASSETS.md](ASSETS.md)。

## 检查命令一览

| 命令 | 作用 |
| --- | --- |
| `npm run check` | 检查隐藏规则、名册与 manifest 是否一致、glb 路径和占位标记 |
| `npm run check -- --require-files` | 同上，并在 glb 缺失时失败 |
| `npm run build` | 运行 check、TypeScript 类型检查并打包到 `dist/` |
| `npm run verify` | 用 Chrome 做交互检查（需要本机安装 Google Chrome） |
