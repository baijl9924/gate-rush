/**
 * 《3 分钟火场逃生：3D 宿舍浓烟实战演练 · SMOKE ESCAPE 3D》
 * 专为 2026 Qoder × NVIDIA 高校创造力大赛 · Hack4Good（防灾应急）打造。
 * 所有物理尺寸、烟雾分层高度、生理含氧衰减、灭火速率与评判阈值集中配置。
 */

export const FIXED_DT = 1 / 60;
export const TIME_LIMIT_SEC = 180; // 3 分钟黄金火场逃生倒计时

// 人物物理与视野高度（单位：米）
export const STAND_EYE_Y = 1.62; // 直立视线高度（易落入顶部浓烟层！）
export const CROUCH_EYE_Y = 0.78; // 弯腰低姿贴地视线高度（清晰看到地脚绿色安全指示灯！）
export const PLAYER_RADIUS = 0.36;
export const WALK_SPEED = 3.9; // 直立快步走（m/s）
export const SPRINT_SPEED = 5.35; // 紧急疾跑（m/s，浓烟中疾跑耗氧剧增！）
export const CROUCH_SPEED = 2.75; // 低姿弯腰快行（m/s）
export const KEY_TURN_SPEED = 2.15; // 键盘 Q/E 视角转向速度（rad/s）
export const INTERACT_RANGE = 2.65; // 门、室友、洗手台、灭火器、报警器、窗户交互距离（米）

// 真实分层烟雾动力学（天花板高度 3.1m）
export const CEILING_HEIGHT = 3.1;
export const INITIAL_SMOKE_Y = 2.65; // 初始烟雾天花板下沿
export const MIN_SMOKE_Y = 1.08; // 烟雾最深下沉至 1.08m（弯腰 0.78m 始终位于相对清净空气层！）
export const CLOSED_DOOR_SMOKE_FACTOR = 0.62; // 出廊后随手关门使浓烟下沉速率显著放缓

// 生理血氧 / 体力与热伤害参数（高临场致死压力：站立吸毒烟数秒即缺氧昏迷，违规操作立刻触发警示 CG！）
export const MAX_OXYGEN = 100;
export const MAX_HEALTH = 100;
export const SMOKE_O2_DRAIN_STANDING = 16.5; // 站立直吸浓烟每秒剧烈掉氧（数秒即昏迷倒地！）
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
export const FIRE_SUPPRESS_RATE = 0.65; // 对准火源根部约 1.55 秒彻底扑灭初期明火
export const FIRE_REGROW_RATE = 0.06; // 已断电或普通余火复燃速率
export const ELECTRICAL_LIVE_REGROW_RATE = 0.16; // 未拉总闸的带电火源持续短路复燃更快！

// 场景 3（固守待援）等待救援与主动挥手引导参数
export const RESCUE_WAIT_DURATION_SEC = 14.0;
export const RESCUE_WAVE_TIME_BONUS = 2.6; // 在阳台挥手/晃手机手电每次让消防云梯提前 2.6s 定位！
export const RESCUE_WAVE_COOLDOWN_SEC = 2.5;

// 房间与建筑常量（宿舍楼 4 层平面：X ∈ [-16, 16], Z ∈ [-10, 12]）
export const FLOOR_MIN_X = -16;
export const FLOOR_MAX_X = 16;
export const FLOOR_MIN_Z = -10;
export const FLOOR_MAX_Z = 12;

export const COMPETITION_HASHTAG = '#2026 Qoder 高校创造力大赛';
