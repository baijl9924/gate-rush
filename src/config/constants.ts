/**
 * 《3 分钟火场逃生：3D 宿舍浓烟实战演练 · SMOKE ESCAPE 3D》
 * 专为 2026 Qoder 高校创造力大赛 · Hack4Good（防灾应急）打造。
 * 所有物理尺寸、烟雾分层高度、生理含氧衰减、灭火速率与评判阈值集中配置。
 */

export const FIXED_DT = 1 / 60;
// 「3 分钟」指一局体验时长，不是火场标准：不再 180s 硬判负。
// 150s 后烟气持续加浓（渐进压力），300s 仍未脱险 / 未获救才判定火势全面蔓延。
export const TIME_LIMIT_SEC = 300;
export const LATE_PRESSURE_START_SEC = 150;
export const LATE_PRESSURE_DRAIN_RAMP = 0.02; // 每超出 1 秒，额外掉氧速率 +0.02%/s（200s 时约 1%/s）

// 人物物理与视野高度（单位：米 — 火场紧迫感优先：急切快跑 + 52m 真实长走廊纵深！）
export const STAND_EYE_Y = 1.62; // 直立视线高度（易落入顶部浓烟层！）
export const CROUCH_EYE_Y = 0.78; // 弯腰低姿贴地视线高度（清晰看到地脚绿色安全指示灯！）
export const PLAYER_RADIUS = 0.36;
export const WALK_SPEED = 3.75; // 急切快步小跑（m/s，贴合火场紧迫求生心态）
export const SPRINT_SPEED = 5.45; // 全力冲刺疾跑（m/s，浓烟中疾跑耗氧剧增！）
export const CROUCH_SPEED = 2.65; // 低姿弯腰急行（m/s，既稳又快）
export const KEY_TURN_SPEED = 2.15; // 键盘 Q/E 视角转向速度（rad/s）
export const INTERACT_RANGE = 2.85; // 门、室友、洗手台、灭火器、报警器、窗户交互距离（米）

// 真实分层烟雾动力学（现代高校宿舍楼层高 3.65m，空间更舒展通透）
export const CEILING_HEIGHT = 3.65;
export const INITIAL_SMOKE_Y = 3.1; // 初始烟雾聚于顶棚，留出真实观察与判断窗口
export const MIN_SMOKE_Y = 1.12; // 烟雾最深下沉至 1.12m（弯腰 0.78m 始终位于相对清净空气层！）
export const CLOSED_DOOR_SMOKE_FACTOR = 0.62; // 出廊后随手关门使浓烟下沉速率显著放缓

// 生理血氧 / 体力与热伤害参数（高临场致死压力：站立吸毒烟数秒即缺氧昏迷，违规操作立刻触发警示 CG！）
export const MAX_OXYGEN = 100;
export const MAX_HEALTH = 100;
export const SMOKE_O2_DRAIN_STANDING = 16.5; // 站立持续直吸浓烟的峰值掉氧速率
export const SMOKE_STAND_RAMP_SEC = 4.0; // 刚抬头进烟时从 40% 速率逐步升到峰值，给新手反应时间
export const SMOKE_O2_DRAIN_CROUCHING = 1.25; // 弯腰低姿慢速掉氧（配合湿毛巾安全撤离）
export const SPRINT_SMOKE_O2_MULTIPLIER = 1.45; // 浓烟中剧烈喘息疾跑加速吸入有毒 CO
export const WET_TOWEL_SMOKE_REDUCTION = 0.42; // 湿毛巾捂口鼻使有毒烟气伤害降为 42%
export const CLEAN_AIR_O2_REGEN = 5.0; // 在阳台上风口/门缝封堵净气区缓慢回氧
export const FIRE_PROXIMITY_RADIUS = 2.75; // 贴近明火灼伤半径（走廊全宽封路，不可贴墙硬冲！）
export const FIRE_HEAT_DPS = 68.0; // 硬闯明火每秒剧烈热灼伤（约 1.5s 致命）
export const BACKDRAFT_HEALTH_DAMAGE = 100; // 未测门温强推滚烫高温门触发 600°C 轰燃瞬间致命 → 立即触发轰燃警示 CG！
export const BACKDRAFT_O2_DAMAGE = 40;
export const ELEVATOR_TRAP_O2_PENALTY = 100; // 误乘火场电梯断电困梯与烟囱毒烟倒灌致命 → 立即触发电梯陷阱 CG！
export const ELEVATOR_TRAP_TIME_PENALTY = 15;
export const WATER_ELECTRICAL_SHOCK_DAMAGE = 100; // 未断电直接泼水灭带电电瓶火触发强电弧触电致命 → 立即触发触电警示 CG！
export const CEILING_DEBRIS_DAMAGE = 48; // 未躲开走廊受热坠落灯罩/火星重伤砸击

// 干粉灭火器（PASS 提拔握压）与火势复燃
export const EXTINGUISHER_MAX_AMMO = 100;
export const EXTINGUISHER_DRAIN_PER_SEC = 23;
export const EXTINGUISHER_RANGE = 5.4;
export const EXTINGUISHER_CONE_COS = 0.84; // ~33° 扇形喷射锥
export const FIRE_SUPPRESS_RATE = 0.5; // 对准火源根部约 1.0–1.6 秒扑灭初起小火
export const FIRE_REGROW_RATE = 0.06; // 已断电或普通余火复燃速率
export const ELECTRICAL_LIVE_REGROW_RATE = 0.16; // 未拉总闸的带电火源持续短路复燃更快！

// 「小火快灭、大火快逃」：火势随时间自然增长，超过可控上限后灭火器失效
export const FIRE_CONTROL_LIMIT = 0.88; // 火势强度 ≥ 此值即「失控」，只能撤离或封门待援
export const FIRE_GROWTH_LIVE = 0.0062; // 带电起火自然增长速率（/s，0.42 → 0.88 约 74s）
export const FIRE_GROWTH_CUT = 0.0015; // 断电后自然增长速率（/s）
export const FIRE_GROWTH_NORMAL = 0.004; // 普通可燃物起火自然增长速率（/s）
export const FUTILE_SPRAY_SEC = 1.5; // 对失控大火持续喷射超过该时长记为「恋战」失误

// 场景 3（固守待援）等待救援与主动挥手引导参数
export const RESCUE_WAIT_DURATION_SEC = 14.0; // 报清位置后的（游戏时间压缩）救援抵达时长
export const RESCUE_WAIT_VAGUE_SEC = 26.0; // 报警时没讲清楼栋房号，救援定位明显变慢
export const RESCUE_WAVE_TIME_BONUS = 2.6; // 在阳台挥手/晃手机手电每次让消防云梯提前 2.6s 定位！
export const RESCUE_WAVE_COOLDOWN_SEC = 2.5;

// 房间与建筑常量（真实高校单层 52m 长走廊平面：X ∈ [-26, 26]，东/西 3D 防烟楼梯间延伸至 ±32.6m）
export const CORRIDOR_HALF_LEN = 26.0;
export const STAIR_ENTER_X = 26.45;
export const STAIR_START_X = 26.8;
export const STAIR_END_X = 31.2;
export const ESCAPE_WIN_X = 31.45;
export const STAIR_BACK_X = 32.6;
export const FLOOR_MIN_X = -27;
export const FLOOR_MAX_X = 27;
export const FLOOR_MIN_Z = -10;
export const FLOOR_MAX_Z = 12;

export const COMPETITION_HASHTAG = '#2026 Qoder 高校创造力大赛';
