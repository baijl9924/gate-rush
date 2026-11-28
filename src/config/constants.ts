/**
 * 《光速 Token：算力突围 · TOKEN RUSH 3D》全局集中配置
 * 专为 2026 Qoder × NVIDIA 高校创造力大赛 · LifeHack（音乐与视觉实验 / 3分钟浏览器创意小游戏）打造。
 */

export const FIXED_DT = 1 / 60; // 60Hz 确定性固定步长
export const RACE_TIME_LIMIT_SEC = 120; // 120 秒响应超时倒计时（归零触发 HTTP 504 Timeout）

// 4 通道 GPU 光纤数据总线尺寸（单位：米）
export const LANE_COUNT = 4;
export const LANE_WIDTH = 3.2;
export const ROAD_WIDTH = LANE_COUNT * LANE_WIDTH; // 12.8m
export const ROAD_HALF_WIDTH = ROAD_WIDTH / 2; // 6.4m
export const LANE_CENTERS: readonly number[] = [-4.8, -1.6, 1.6, 4.8];
export const PLAYER_MIN_X = -5.55;
export const PLAYER_MAX_X = 5.55;

// 玩家赛博光梭碰撞体尺寸
export const PLAYER_HALF_W = 0.44;
export const PLAYER_HALF_L = 0.95;
export const PLAYER_HEIGHT = 1.45;

// 吞吐速率与动力学（显示吞吐 = speed * DISPLAY_TOKS_SCALE，单位 TOK/S）
export const DISPLAY_TOKS_SCALE = 3.6; // 巡航 ~100 TOK/S，超频飙破 165+ TOK/S！
export const CRUISE_ACCEL = 16.5;
export const BRAKE_DECEL = 22.0;
export const NITRO_BONUS_SPEED = 15.0; // 超频推进额外速度
export const FEVER_BONUS_SPEED = 4.6; // 共振狂暴（Combo >= 5）额外速度
export const CRASH_RECOVER_SPEED = 12.0; // 撞墙降频后的重启速度
export const SPEEDBUMP_SLOW_FACTOR = 0.74; // 未跃过延迟脉冲带时的降速系数

// 横向漂移压弯手感
export const STEER_ACCEL = 76.0;
export const STEER_MAX_VX = 10.4;
export const STEER_DAMPING = 11.5;
export const SLIP_STEER_MULTIPLIER = 0.56; // 过热降频区抓地衰减
export const MAX_LEAN_RAD = 0.3; // 光梭机翼最大滚转倾角 ~17°

// 脉冲跃迁跳跃（实测滞空 ~0.71s，最高点 ~1.87m，轻松飞跃所有低矮安全障碍）
export const JUMP_VELOCITY = 10.6;
export const JUMP_GRAVITY = 30.0;
export const JUMP_BUFFER_SEC = 0.14;
export const COYOTE_TIME_SEC = 0.08;
export const VAULT_CLEARANCE_TOLERANCE = 0.14;

// 液冷超频能量与 ROOT 护盾
export const NITRO_MAX = 100;
export const NITRO_START = 38;
export const NITRO_MIN_TO_START = 14;
export const NITRO_DRAIN_PER_SEC = 28;
export const NITRO_PASSIVE_PER_SEC = 2.6;
export const NITRO_GAIN_NEAR_MISS = 18;
export const NITRO_GAIN_CRYSTAL = 38;
export const NITRO_GAIN_GLITCH_VAULT = 22;
export const NITRO_GAIN_RATE_DASH = 20;
export const SHIELD_DURATION_SEC = 4.8;

// 极限贴墙擦肩（Near-Miss）与超频共振（OVERDRIVE）
export const NEAR_MISS_LAT_MARGIN = 1.08;
export const NEAR_MISS_MIN_SPEED = 18.0;
export const NEAR_MISS_COOLDOWN_DECAY = 3.8;
export const FEVER_COMBO_THRESHOLD = 5;

// 容错与惩罚（永不中途强制退场，保证完整输出或 504 结算）
export const CRASH_TIME_PENALTY_SEC = 3.5; // 触发堆栈异常自动热重启 -3.5s
export const CRASH_INVULN_SEC = 2.1;
export const CRASH_STUMBLE_SEC = 0.48;
export const RED_LIGHT_PENALTY_SEC = 3.0; // 硬撞 503 限流墙扣时 -3.0s

// 算力积分体系
export const SCORE_PER_METER = 1.0;
export const SCORE_NEAR_MISS_BASE = 200;
export const SCORE_GLITCH_VAULT = 480;
export const SCORE_OBSTACLE_VAULT = 200;
export const SCORE_CRYSTAL = 280;
export const SCORE_ROOT_KEY = 320;
export const SCORE_RATE_DASH = 420;
export const SCORE_OK_PASS = 140;
export const SCORE_FINISH_BONUS_PER_SEC = 90;

// 生成与剔除视野窗口（米）
export const SPAWN_AHEAD_MIN = 115;
export const SPAWN_AHEAD_MAX = 145;
export const DESPAWN_BEHIND = 26;
export const INTERSECTION_SPACING = 460; // 每 460 米一座 API 限流安全闸门

export const COMPETITION_HASHTAG = '#2026 Qoder 高校创造力大赛';
