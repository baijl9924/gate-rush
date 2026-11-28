# 设计方案 DESIGN · 光速 Token：算力突围（TOKEN RUSH 3D）

## 1. 赛事定位与创意切入
面向 **2026 Qoder × NVIDIA 高校创造力大赛 · LifeHack 生活娱乐赛道**（官方示例：「音乐与视觉实验」「浏览器 3 分钟小游戏」）。将大学生/开发者的 AI 编程与显卡算力记忆（防火墙、Bug 无人机、`while(true)` 死循环、过热降频、API 429/503/504）转化为纯前端 3D 音频律动光梭穿梭体验。

## 2. 音画同步与核心机制
- **Audio-Visual Beat Sync**：`SoundEngine` 实时输出 `beatPulse (0..1)`，每一拍 Synthwave 底鼓直接驱动 GLSL 光纤 PCB 波纹、跨道巨型霓虹拱门辉光、天空量子核心日环与光梭全息频谱条。
- **高张力风险回报**：贴墙零延迟擦肩（`Near-Miss`）→ `5` 连击点燃 `OVERDRIVE`；`429 WARN` 闸门极限冲关；`503 BLOCK` 穿行青色代理后门。
- **公平性与零劝退设计**：`spawner.ts` 保证任意路段绝不生成四车道绝路墙、`engine.ts` 内置同车道防穿模限速；堆栈异常撞墙扣减 `3.5s` TTL 并触发 `2.1s` 无敌热重启，确保所有玩家与评委均可体验完整冲线或 `504` 结算并领取高清压测体检单 PNG。

## 3. 模块架构
- `src/config/`：物理常量、三扇区参数曲线、8 项搞笑算力称号规则。
- `src/sim/`：零 DOM/Three.js 依赖的 60Hz 纯函数确定性引擎（Mulberry32 种子 PRNG）。
- `src/render/`：Three.js 第一视角双翼赛博光梭 + 追尾光梭、5 套 GLSL 着色器、`UnrealBloomPass`、`GameFeelController` 震屏/顿帧/粒子池、Canvas 2D 压测体检单。
- `src/audio/`：零外部素材 WebAudio API Synthwave 音画同步合成器。
