# GESTURES.md · 手势交互实现说明

最后更新：2026-12-09。本文描述当前代码的实际行为；**数值以源码为准**，改动代码后请同步本节表格。

## 1. 文件与职责

| 文件 | 职责 |
|---|---|
| `hand-gestures.js` | 纯逻辑：`classifyHand` 单帧分类、`createGestureTracker` 平滑与确认、`createHandActions` 手势→动作。无 DOM 依赖，可直接单测。 |
| `hand-controller.js` | 运行环境：模型加载、摄像头、推理循环、骨架绘制、光标、HUD 与状态机、错误提示、生命周期回收。 |
| `scene.js` | `handTargetAt(x, y)` 屏幕坐标 → 挂饰索引（投影 + 像素半径 + 重叠时深度优先）；`clearHandHover()` 清除高亮；`setMemoryRevealed()` 在相纸展开后隐藏挂饰副本。 |
| `memory-experience.js` | 照片阅读阶段机，向手势层暴露 `phase`。阶段：`idle` / `approach` / `reveal` / `reading` / `changing` / `return`。 |
| `main.js` | 组装依赖，`setSpread` 会调用 `hands.clearMode()`，确保手动切换模式不被摄像头缓存的模式覆盖。 |
| `index.html` | `#hand-video`、`#hand-skeleton`、`#hand-hud`、`#hand-cursor`、`#hand-start` 等节点。 |
| `scripts/copy-vision.mjs` | 复制 wasm 与许可到 `public/vision/`，`postinstall` 与 `build` 各执行一次。 |

## 2. 数据流

```
getUserMedia(640×480, 24fps)
      │
      ▼
<video srcObject>  ──(currentTime 变化才推理, ≥55ms)──▶  HandLandmarker.detectForVideo
                                                              │
                                          landmarks[0] / worldLandmarks[0]
                                                              │
                                                              ▼
                                                     classifyHand()
                                                              │  gesture + 归一化坐标 + gap
                                                              ▼
                                            createGestureTracker.update()
                                                              │  平滑 / 确认延时 / 丢失保持
                                                              ▼
                                              createHandActions.update(hand, phase, now)
                                                              │  select / spread / gather / close
                                                              ▼
                                        scene.setSpread / openMemory / memory.close
```

旁路：`draw()` 用 21 个关键点与 21 条连线画骨架；`handle()` 每帧更新光标位置与命中状态。

## 3. 单帧判定

归一化尺度 `palm = max(d(0,9), d(5,17))`，优先用 `worldLandmarks` 的三维距离，缺失时用归一化坐标并乘画幅比例修正 x。

| 手势 | 条件 | 备注 |
|---|---|---|
| `far` | 图像平面掌心尺度 < 0.055 | 优先判定，不参与后续动作 |
| `fist` | 四指指尖到根部 < `palm×0.63`，指尖比关节更近腕，拇指食指距 < `palm×0.95` | 先于 pinch 判定，避免握拳被读成捏合 |
| `pinch` | `d(4,8)/palm` < 0.31（上一帧为 pinch 时 < 0.48） | 双阈值滞回 |
| `open` | 四指全部「伸直」 | 伸直 = 两段向量对齐度 > 0.5 且 `d(tip,0) > d(joint,0)×1.12` |
| `hover` | 其余情况 | 只移动光标 |

返回的 `x` 为 `1 - landmarks[8].x`（镜像），`y` 为 `landmarks[8].y`。

## 4. 稳定性参数

`createGestureTracker`

| 参数 | 值 | 说明 |
|---|---|---|
| 确认延时 | pinch 105 / open 200 / fist 230 / hover 100 / far 140 ms | 候选手势需持续超过该时长才生效 |
| 位置平滑 | `alpha = 1 - exp(-dt/48)` | 约 48ms 时间常数；`dt` 上限 100ms |
| 重新捕获 | 间隔 > 180ms | 判定为重新捕获，`alpha = 1` 直接吸附并重置候选 |
| 丢失保持 | < 180ms | 返回 `present:false, held:true`，保持上一手势与坐标 |

`createHandActions`

| 机制 | 值 | 说明 |
|---|---|---|
| 指向打开 | `DWELL_MS = 340`（在 `hand-controller.js`） | 同一枚挂饰连续命中 340ms 即自动打开，无需捏合 |
| 捏合上膛 | 布尔 | 保持捏合期间只触发一次，手势变化后重新上膛；捏合现在只是「免停留」的快捷方式 |
| 模式去重 | `mode` | 已是 `stars` 时张手不再触发，已是 `tree` 时握拳不再触发 |
| 阅读态关闭 | 握拳 650ms | 仅 `phase === 'reading'` 生效 |
| 翻页触发 | `PAGE_SWIPE_FIRE = 0.09` | 相对锚点的横向位移超过屏宽 9%（约 5–6cm）翻一张，与手势形状无关 |
| 锚点跟随 | 触发即令 `anchor = hand.x` | 停住不动不会连翻；继续同向滑每 9% 再翻一张 |
| 锚点保留 | `PAGE_ANCHOR_GRACE = 300` | 手短暂丢失 300ms 内不清锚点，避免一次抖动把行程清零 |
| 入阅读吸附 | `READING_SETTLE_MS = 240` | 打开照片后的前 240ms 锚点跟手移动，避免刚打开时的漂移被算成翻页 |
| 手动模式同步 | `clearMode()` | 点击底部模式按钮后清空缓存，防止下一次手势被判为「无变化」 |

翻页方向以 `hand.x`（已镜像的屏幕坐标）为准：向右滑 → 下一张，向左滑 → 上一张。手离开画面超过 300ms 后锚点清除，下次以新位置为起点。`dragProgress()` 返回 0–1 的行程比例，供光标环使用。

**为什么翻页不再绑定捏合**：捏合拖动要求「一边保持捏合一边横移」，而分类器在横移过程中会短暂跌出 pinch（约每十几帧一次），一旦锚点因此清零，行程永远到不了阈值——这就是实测「时灵时不灵」的主因。现在滑动只看手的位置，手势形状只用于区分「握拳＝收回」。

## 5. 手势 × 阶段 行为矩阵

| 阶段 | pinch | open | fist | hover / 其他 |
|---|---|---|---|---|
| `idle`（树/星光，抽屉关闭） | 立即选中瞄准的挂饰（免停留） | → 星光漫游（瞄准挂饰时不触发） | → 冬夜之树（瞄准挂饰时不触发） | 指向并停留 340ms → 自动打开 |
| `idle` + 抽屉打开 / 沉浸以外弹层 | — | — | — | 只移动光标，光标隐藏 |
| `approach` / `reveal` / `changing` / `return` | — | — | — | 只移动光标 |
| `reading` | 左右滑动 → 上一张 / 下一张 | 左右滑动 → 上一张 / 下一张 | 保持 650ms → 关闭照片，不翻页 | 左右滑动 → 上一张 / 下一张 |

翻页只在 `phase === 'reading'` 生效，手势形状不影响滑动判定；`changing` 阶段（换页动画 110ms + 210ms）不再接收翻页，过渡中到达的请求会暂存一次，动画结束后补执行。

## 6. 光标与命中

- 打开：`scene.handTargetAt()` 返回索引后，同一枚挂饰需连续命中 `DWELL_MS = 340`（`hand-controller.js`）即自动打开；中途换到别的挂饰或脱离会重新计时。
- 打开后重新上膛：关闭照片时记录 `lastOpened`，同一枚挂饰要「先离开全部挂饰一次」（`leftTargets`）才能再次打开，避免手停在原处造成反复开关；另加 900ms 冷却兜底。
- 命中半径：`min(64, max(28, 挂饰屏幕高度 × 0.7))` 像素，按挂饰到相机距离换算；`dist/radius < 1` 计入候选。
- **重叠优先级**：九枚挂饰在屏幕上可能互相覆盖。候选按屏幕距离排序后，取「距离最佳值 +0.35 以内」的重叠组，在其中选离相机最近的一枚；深度需近 0.4 个世界单位才替换，避免等深挂饰之间来回跳。
- 停留可视化：光标用 `--lock`（0–1）驱动 conic-gradient 环形进度，填满即打开并转为外发光；用户能看见「再等一下就会打开」。
- 捏合是可选加速：瞄准某枚挂饰时捏合可跳过 340ms 停留直接打开；没瞄准任何挂饰时捏合不动作，HUD 提示“先指向一枚相框，停稳就会打开”。
- 瞄准挂饰期间不响应张手/握拳，避免“张手散开”与“打开照片”同时触发。
- 光标节点在照片对话框打开时被重新挂载进 `<dialog>`，保证层级在相纸之上；阅读态用 `.dragging` 样式显示滑动行程，不做命中判定。
- 翻页成功会给对应方向按钮加 `gesture-pulse` 类 440ms，作为「这一页确实翻过去了」的确认。

## 7. 生命周期与错误

- **epoch 令牌**：每次 `begin()`/`stop()` 自增，异步环节（模型加载、`getUserMedia`、raf 回调）在关键点校验，过期即丢弃，防止重复点击开启产生双流。
- **自动停止**：`visibilitychange` 为 hidden、`pagehide`、摄像头 track `ended`、`stream` 非 active。
- **错误映射**：`NotAllowedError`/`SecurityError` → 权限；`NotFoundError` → 无设备；`NotReadableError`/`TrackStartError` → 被占用；`UnsupportedError` → 非安全上下文；`ModelError` → 模型缺失。GPU delegate 失败自动回退 CPU，再失败才报 `ModelError`。
- **状态**：`off` / `loading` / `permission` / `running` / `error`，`setState` 同时更新按钮文案、HUD、`#open-guide` 的 `aria-label` 与 `camera-on` 类。

## 8. 当前限制

1. 单手、单目标；不支持双手，也不覆盖抽屉与输入框。
2. 阈值是通用值，未按手掌大小、手套、弱光做校准；`palm` 归一化能吸收距离差异，但不能吸收手型差异。
3. 命中仍是「屏幕坐标 + 深度优先」的近似，没有真实的指向射线；挂饰完全重合时仍可能选到非预期那枚。
4. 指向即打开意味着「停在挂饰上」与「想打开」无法区分：手在树前停留超过 340ms 就会打开照片。若实测误开偏多，把 `DWELL_MS` 调到 450–550 即可。
5. 翻页是位移判定，不是速度判定：手慢慢横移也会翻页，快速一划与缓慢拖过同样是「一张」。
6. 未在真机测帧率、发热、模型首帧耗时；灵敏度参数全是按代码推算，缺手感数据。

## 9. 测试

`npm test` 运行 `tests/gestures.test.mjs` 与 `tests/music.test.mjs`，共 24 个用例：

- 手势 17 个：五类单帧判定、捏合滞回、畸形关键点、确认延时、丢失保持、滑动逐档触发与停住不连翻、任意手势形状都能翻页、刚打开时的漂移不计为翻页、丢帧后锚点保留、保留窗口过期、握拳关闭、模式切换去重、过渡期忽略手势。
- 音乐 7 个：16 小节结构、旋律落在小节内、旋律限在 G 大调与钟琴音域、低音音域、垫音不低于低音、首尾以属音衔接；外加一个用模拟 Web Audio 跑通「建立音频图 → 排一个小节 → 淡出停止 → 从后台返回不自动开声」的冒烟用例。

用例不依赖摄像头、也不依赖真实音频设备。新增或调整阈值时先跑这组测试。

## 10. 改动建议（待与产品确认优先级）

- **阈值集中**：把散在 `hand-gestures.js` 的数字提为具名常量对象，便于调参与文档对齐。
- **真机取手感数据**：录一段指向、滑动的手部画面，回放关键点统计命中率与误触率，再定 `DWELL_MS` 与半径系数，而不是继续按代码推算。
- **指向射线**：用食指的 MCP→tip 方向构造三维射线求交，替代屏幕距离，彻底解决重叠选错。
- **滑动速度门限**：当前按位移触发，慢速横移也会翻页；若要接近手机滑动的手感，可加「位移/时间」阈值，但要同时保留兜底，避免重演「时灵时不灵」。
- **性能**：确认 wasm 走 SIMD 版本；必要时把推理降到 12–15Hz，渲染保持 60fps。
- **降级体验**：无摄像头/拒绝授权时，把「点击试用」做成明确的备选路径，而不是提示失败。
