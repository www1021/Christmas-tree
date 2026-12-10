# 素材记录

主场景、模型、粒子、着色器、图标与冬日圆舞曲（`music.js`，Web Audio 现场合成）为本轮编写。

## 字体

Cormorant Garamond，SIL Open Font License。字体文件和许可证从已核实的 Aurora Noël 仓库字体目录取得，许可保存在 public/assets/OFL-Cormorant-Garamond.txt。字体版权归对应权利人。

## 示例相册照片

开源版本**不包含任何私人照片**。默认相册使用 4 张 Unsplash 风景素材作为示例，保存在 `public/samples/`：

- https://images.unsplash.com/photo-1418985991508-e47386d96a71
- https://images.unsplash.com/photo-1464822759023-fed622ff2c3b
- https://images.unsplash.com/photo-1470770841072-f978cf4d019e
- https://images.unsplash.com/photo-1473448912268-2022ce9509d8

这些图片只用于展示相框版式。想换成自己的照片：把图片放进 `public/photos/`（该目录已被 `.gitignore` 忽略，不会被提交），然后修改 `memories.js` 中的 `src` 与 `title`。页面上的“放入我的照片”也可以在浏览器本地临时预览照片，刷新后恢复示例。

三维相框按原图比例适配，阅读器完整展示照片；照片始终在浏览器本地处理。

## 手势识别模型

MediaPipe Tasks Vision `@mediapipe/tasks-vision` 1.3.0，Apache License 2.0。模型与运行时代码自托管，不请求外部 CDN，摄像头画面也不离开浏览器。

| 文件 | 体积 | 来源 |
|---|---|---|
| `public/vision/hand_landmarker.task` | 7.5 MB | `@mediapipe/tasks-vision` 官方 Hand Landmarker 模型 |
| `public/vision/wasm/`（4 个文件） | 29 MB | npm 包内 wasm 运行时，`scripts/copy-vision.mjs` 在 `postinstall` 与 `build` 时复制 |
| `public/vision/LICENSE` | — | Apache License 2.0 原文 |
| `public/vision/NOTICE` | 1.3 MB | 该包的第三方声明 |

`dist/` 因此约 41 MB。首次构建需要 `npm install` 才能取得 wasm 与模型；缺失时页面会提示“手势模型没有加载成功”。

## 依赖

Three.js（MIT）与 Vite（MIT）的许可证随 npm 包分发。未把此前研究的圣诞树仓库整项目复制为本项目代码。
