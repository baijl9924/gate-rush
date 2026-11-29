# 素材来源与许可（CREDITS）

本项目源码以 [MIT License](./LICENSE) 开源；以下第三方素材**不适用** MIT，按各自原许可使用。

## PBR 材质贴图 · Poly Haven（CC0 公共领域）

| 文件 | Poly Haven 素材名 | 链接 |
|---|---|---|
| `public/textures/floor_*.webp` | brown_floor_tiles | https://polyhaven.com/a/brown_floor_tiles |
| `public/textures/wall_*.webp` | beige_wall_001 | https://polyhaven.com/a/beige_wall_001 |
| `public/textures/wood_*.webp` | wood_cabinet_worn_long | https://polyhaven.com/a/wood_cabinet_worn_long |
| `public/textures/metal_*.webp` | metal_plate_02 | https://polyhaven.com/a/metal_plate_02 |
| `public/textures/concrete_*.webp` | concrete_wall_004 | https://polyhaven.com/a/concrete_wall_004 |
| `public/textures/brick_*.webp` | brick_wall_001 | https://polyhaven.com/a/brick_wall_001 |

CC0 无需署名，此处列出原素材页以便核查（本项目已将原 1K JPG 无损缩放转为 WebP 以减小加载体积）。

## 消防救援实景照片 · Wikimedia Commons

| 文件 | 作者 | 许可 | 原图页面 |
|---|---|---|---|
| `public/images/fire_rescue_real.jpg` | [Riba](https://commons.wikimedia.org/wiki/User:Riba) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [File:Firefighter_truck_Montreal.JPG](https://commons.wikimedia.org/wiki/File:Firefighter_truck_Montreal.JPG) |

> 依据 CC BY-SA 3.0 协议署名原作者并链接原图与许可条款；该图片仅作原图尺寸展示，未作衍生修改。

## 角色配音 · 25 条中文语音（`public/audio/voice/*.mp3`）

- 生成工具：`edge-tts`（Microsoft Edge 神经网络中文语音）
- 使用声线：`zh-CN-XiaoxiaoNeural`、`zh-CN-XiaoyiNeural`、`zh-CN-YunjianNeural`、`zh-CN-YunxiaNeural`、`zh-CN-YunxiNeural`、`zh-CN-YunyangNeural`
- 台词文本为本项目原创，并结合自研 WebAudio 物理声学滤镜处理（走廊广播带通、厚木门低通闷声、室外扩音器回声）。

## 环境与交互音效

所有火灾警报、火焰、呛咳、灭火器、电弧、门锁、手机震动等音效均由 WebAudio API 实时合成（`src/audio/soundEngine.ts`），无外部音频素材。
