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

## 电影配乐与实景音效 · Openverse / Freesound（`public/audio/sfx/*.mp3`）

| 文件 | 原标题与作者 | 许可 | 原音频页面 |
|---|---|---|---|
| `public/audio/sfx/bgm_tension.mp3` | "Dramatic Action" by tyops | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://freesound.org/people/tyops/sounds/588709 |
| `public/audio/sfx/sfx_fire_loop.mp3` | "FireBurning.wav" by pcaeldries | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://freesound.org/people/pcaeldries/sounds/28314 |
| `public/audio/sfx/sfx_cinema_boom.mp3` | "Cinematic Boom Impact Warning" by EminYILDIRIM | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | https://freesound.org/people/EminYILDIRIM/sounds/541600 |
| `public/audio/sfx/sfx_cinema_whoosh.mp3` | "Whoosh Simpler" by original_sound | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | https://freesound.org/people/original_sound/sounds/364660 |
| `public/audio/sfx/sfx_fire_siren.mp3` | "German fire engine" by Breviceps | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | https://freesound.org/people/Breviceps/sounds/465700 |

> 完整署名声明：
> - "Dramatic Action" by tyops is licensed under CC BY 4.0. To view a copy of this license, visit https://creativecommons.org/licenses/by/4.0/.
> - "FireBurning.wav" by pcaeldries is licensed under CC BY 4.0. To view a copy of this license, visit https://creativecommons.org/licenses/by/4.0/.
> - "Cinematic Boom Impact Warning" by EminYILDIRIM is licensed under CC BY 4.0. To view a copy of this license, visit https://creativecommons.org/licenses/by/4.0/.
> - "Whoosh Simpler" by original_sound is licensed under CC BY 3.0. To view a copy of this license, visit https://creativecommons.org/licenses/by/3.0/.
> - "German fire engine" by Breviceps is marked with CC0 1.0. To view the terms, visit https://creativecommons.org/publicdomain/zero/1.0/.

## 其余交互微音效

灭火器喷射、缺氧耳鸣、脚步、门锁、电弧、手机震动等短促反馈音效仍由 WebAudio API 实时合成（`src/audio/soundEngine.ts`），与上述实景音频统一经压缩/滤波混音总线输出，并在角色语音播放时自动闪避背景配乐（-10 dB）。
