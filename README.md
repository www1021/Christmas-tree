# NOËL · 冬夜来信

一棵可以**用手势交互**的三维圣诞树：粉白粒子树身、玫瑰金光带、暖金灯点，树上藏着可点开的照片挂饰。打开浏览器，就能在冬夜里翻看回忆、写祝福、听一首现场合成的圆舞曲。

这是纯前端项目，不需要后端、不需要账号，照片和摄像头画面都只在本地浏览器处理。

## 功能

- **三维粒子树**：约 4 万个树身粒子 + 爱心树顶，支持拖动旋转、滚轮缩放、星光散开/聚拢。
- **照片挂饰**：点击树上的相框打开照片阅读器，支持上一张/下一张、键盘左右键、Esc 退出。
- **手势控制**：基于 MediaPipe 本地推理，食指指向挂饰停留约 340ms 自动打开；张手散开星光、握拳归位；看照片时左右滑动翻页、握拳收回。
- **定制面板**：换色（玫瑰鎏光/冰银/森林绿）、编辑祝福文字、放入自己的照片、调整飘雪和自转。
- **声音**：点击后由 Web Audio **现场合成**一首 3/4 拍、66 BPM 的原创冬日圆舞曲，仓库内无任何音频文件。
- **无障碍**：支持 `prefers-reduced-motion`、暂停动态效果、键盘操作；桌面与手机竖屏均有布局。

## 快速开始

需要 Node.js 18+。

```sh
npm install
npm run dev
```

打开终端显示的 `http://127.0.0.1:4173/`。浏览器需要支持 WebGL。

> `npm install` 的 `postinstall` 会把 MediaPipe 的 wasm 运行时复制到 `public/vision/`。这一步不能跳过，否则手势功能会提示模型加载失败。`hand_landmarker.task` 模型已随仓库提供。

## 部署静态版本

```sh
npm run build
python3 -m http.server 8080 --directory dist
```

然后访问 `http://localhost:8080`。直接双击 HTML 不可靠，请用 HTTP 服务。

摄像头手势需要**安全上下文**：线上必须是 HTTPS，本地必须是 `localhost` / `127.0.0.1`；用局域网 IP 的 http 地址打开时，页面会提示无法使用摄像头。

## 手势速查

| 动作 | 结果 |
|---|---|
| 食指指向一枚挂饰并停稳约 340ms | 自动打开照片（光标环填满即将打开） |
| 拇指与食指捏合 | 更快打开，无需停留 |
| 张开五指 | 星光散开 |
| 握拳 | 回到冬夜之树 |
| 看照片时左右滑动手掌 | 上一张 / 下一张，持续同向滑动可连续翻 |
| 看照片时握拳并保持约 0.65s | 收回照片，回到原来的树形与视角 |

顶栏「手势控制」里点「开启摄像头」才是真实识别；面板中三个动作条目也可直接点击试用（不接摄像头）。判定规则、阈值与已知问题见 [`GESTURES.md`](GESTURES.md)。

## 换成你自己的照片

两种方式，照片都**只在浏览器本地处理**：

1. **临时预览**：打开定制面板 →「放入我的照片」，最多 9 张 JPG/PNG/WebP，每张小于 20 MB。刷新后恢复示例照片。
2. **永久替换**：把照片放进 `public/photos/`（该目录已被 `.gitignore` 忽略，不会被提交），然后修改 `memories.js` 里的 `src` 和 `title`：

   ```js
   export const memories = [
     { src: '/photos/my-01.jpg', title: '你的照片标题。' },
     // ...
   ];
   ```

默认相册使用 4 张 Unsplash 风景照作为示例，**仓库里不含任何私人照片**。

## 隐私与数据

- 摄像头画面只在页面内做本地推理，**不上传、不录音**；切到后台或关闭页面会自动停止。
- 没有上传接口：照片、摄像头画面与生成的分享图都只在浏览器本地处理，不经过任何服务器。
- 祝福文字只保存在当前浏览器的 `localStorage`。
- 通过页面选择的新照片只存在于当前页面内存，刷新即恢复示例。

## 手机端功能

以下只在触屏小屏（≤760px）出现，桌面端布局、鼠标与滚轮交互完全未改动：

- **双指捏合缩放**：在树上双指张开/收拢，拉近或拉远观看距离，限制在合理范围内。
- **照片左右滑动翻页**：打开照片后直接左右滑动即可换一张。
- **生成分享图**：主页的「生成分享图」按钮把当前树画面与祝福文字合成一张 1080×1920 竖图，可长按保存到相册或点击下载。整个过程在浏览器本地完成，不上传。

这些功能由 `touch-gestures.js`（纯函数，可单测）和 `share-card.js` 支撑。

## 目录结构

```
.
├── index.html             # 页面结构与内联 SVG 图标
├── main.js                # UI 事件、祝福存储、照片上传
├── scene.js               # Three.js 粒子树、相框与场景动画
├── hand-gestures.js       # 纯函数摄像头手势判定（可单测）
├── hand-controller.js     # MediaPipe 摄像头与手势调度
├── touch-gestures.js      # 纯函数触屏手势判定（可单测）
├── share-card.js          # 浏览器本地合成分享图
├── memory-experience.js   # 照片阅读状态机
├── music.js               # Web Audio 圆舞曲合成
├── memories.js            # 示例相册数据 ← 换成你自己的照片
├── style.css              # 视觉样式与响应式布局
├── public/
│   ├── samples/           # 示例照片（公开素材）
│   ├── assets/            # 字体、相框 SVG、许可文件
│   ├── photos/            # 你自己的照片（已 gitignore）
│   └── vision/            # MediaPipe 模型（wasm 由 postinstall 生成）
├── scripts/               # 复制 wasm 的构建脚本
├── tests/                 # 手势与音乐逻辑单测
└── dist/                  # 构建产物（已 gitignore）
```

## 开发与测试

```sh
npm test          # 31 个单元测试（摄像头手势 + 乐谱与音频图 + 触屏手势）
npm run build     # 复制到 public/vision 后由 Vite 构建到 dist/
```

产品假设、视觉约定与素材来源分别见 [`PRODUCT.md`](PRODUCT.md)、[`DESIGN.md`](DESIGN.md)、[`ASSETS.md`](ASSETS.md)。

## 技术栈与许可

- [Three.js](https://threejs.org/)（MIT）—— 三维粒子与场景
- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe)（Apache-2.0）—— 本地手部关键点识别
- [Vite](https://vite.dev/)（MIT）—— 开发服务器与构建
- [Cormorant Garamond](https://fonts.google.com/specimen/Cormorant+Garamond)（SIL OFL）—— 字体，许可见 `public/assets/OFL-Cormorant-Garamond.txt`
- 示例照片来自 Unsplash，来源链接见 [`ASSETS.md`](ASSETS.md)

本项目代码按 MIT License 开源，详见 [`LICENSE`](LICENSE)。依赖与素材各自遵守其许可。

## 已知限制

- 手势阈值与音乐音量平衡尚未经过真机 / 人耳的系统验证，欢迎实测反馈。
- 手势识别目前按**单手**设计。
- 高精度粒子树对低端设备有压力；系统启用「减少动态效果」或点击暂停可缓解。
