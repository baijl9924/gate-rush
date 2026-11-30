export type ScenarioId = 'corridor_escape' | 'hot_door_detour' | 'shelter_in_place' | 'mystery_drill';

export interface WallRect {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height?: number;
  kind?: 'wall' | 'furniture' | 'glass';
}

export interface DoorSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  axis: 'x' | 'z'; // 门板沿 X 轴还是 Z 轴展开
  isHot: boolean; // 门后是否有明火/高温（未测门温直接拉门将触发轰燃爆燃！）
  hotTempC: number;
  role: 'dorm' | 'east_exit' | 'west_exit' | 'elevator' | 'hot_room';
  blockedByClutter?: boolean; // 违规堆放杂物锁闭，推不开（真实校园安全隐患！）
}

export interface FireSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  intensity: number; // 0..1
  extinguishable: boolean;
  electrical?: boolean;
}

export interface InteractableSpec {
  id: string;
  kind:
    | 'sink_towel'
    | 'alarm_box'
    | 'extinguisher'
    | 'balcony_window'
    | 'roommate'
    | 'breaker_box'
    | 'water_bucket'
    | 'neighbor_403';
  label: string;
  x: number;
  z: number;
  y: number;
}

export interface ExitSignSpec {
  x: number;
  z: number;
  y: number;
  rotY: number;
  text: string;
  lowLevel?: boolean; // 贴地 0.45m 荧光疏散箭头（弯腰时最清晰！）
}

export interface ScenarioConfig {
  id: ScenarioId;
  index: number;
  name: string;
  clockText: string;
  difficulty: string;
  summary: string;
  realLesson: string;
  objectiveBrief: string;
  defaultSeed: number;
  smokeDescentRate: number; // 每秒烟雾下沉米数
  initialSmokeY: number;
  powerOutageAtSec: number; // 线路跳闸断电秒数（<=0 表示不跳闸）
  spawn: { x: number; z: number; yaw: number };
  winGoal: 'reach_exit' | 'shelter_rescue';
  doors: DoorSpec[];
  fires: FireSpec[];
  interactables: InteractableSpec[];
}

/**
 * 大学 4 层宿舍楼真实建筑平面布局（52m 真实长走廊 + 10.4m 宽敞 402 寝室 + 双侧 3D 下行防烟楼梯间）：
 * - 宿舍 402 房间：X ∈ [-5.2, 5.2], Z ∈ [2.2, 9.8]
 * - 主疏散走廊：X ∈ [-26.0, 26.0], Z ∈ [-2.4, 2.2]（全长 52m、宽 4.6m，奔跑逃生极具真实高校纵深感！）
 * - 电梯厅陷阱：北墙正中 X ∈ [-2.4, 2.4], Z = -2.4（火场绝对禁用！）
 * - 东侧安全疏散楼梯门：X = 26.0, Z = -0.1（3D 下行楼梯延伸至 X = 32.6）
 * - 西侧防烟疏散楼梯门：X = -26.0, Z = -0.1（3D 下行楼梯延伸至 X = -32.6）
 */
export const DORM_FLOOR_WALLS: readonly WallRect[] = [
  // 外围北墙（留出电梯厅门框 X ∈ [-1.2, 1.2]）
  { id: 'north_left', minX: -26.4, maxX: -1.2, minZ: -2.8, maxZ: -2.4 },
  { id: 'north_right', minX: 1.2, maxX: 26.4, minZ: -2.8, maxZ: -2.4 },
  // 电梯井封闭背墙（防止穿模进入井道）
  { id: 'elevator_back', minX: -1.6, maxX: 1.6, minZ: -4.2, maxZ: -3.8 },
  { id: 'elevator_l', minX: -1.6, maxX: -1.2, minZ: -4.2, maxZ: -2.4 },
  { id: 'elevator_r', minX: 1.2, maxX: 1.6, minZ: -4.2, maxZ: -2.4 },

  // 走廊南墙（隔开 400 / 401 / 402 / 403 / 407，留出 402 房门通道 X ∈ [-0.85, 0.85]）
  { id: 'corridor_south_l', minX: -26.4, maxX: -0.85, minZ: 2.0, maxZ: 2.4 },
  { id: 'corridor_south_r', minX: 0.85, maxX: 26.4, minZ: 2.0, maxZ: 2.4 },

  // 东侧与西侧楼梯间端墙（留出 1.8m 安全出口门洞 Z ∈ [-1.0, 0.8]）
  { id: 'west_top', minX: -26.4, maxX: -26.0, minZ: -2.8, maxZ: -1.0 },
  { id: 'west_bot', minX: -26.4, maxX: -26.0, minZ: 0.8, maxZ: 2.4 },
  { id: 'east_top', minX: 26.0, maxX: 26.4, minZ: -2.8, maxZ: -1.0 },
  { id: 'east_bot', minX: 26.0, maxX: 26.4, minZ: 0.8, maxZ: 2.4 },

  // 东/西 3D 混凝土防烟楼梯间（从 4F x=±26.0 向下直通 1F 推杆逃生门 x=±32.6！）
  { id: 'west_stair_n', minX: -33.0, maxX: -26.0, minZ: -2.8, maxZ: -2.4 },
  { id: 'west_stair_s', minX: -33.0, maxX: -26.0, minZ: 2.0, maxZ: 2.4 },
  { id: 'west_stair_back', minX: -33.0, maxX: -32.6, minZ: -2.8, maxZ: 2.4 },
  { id: 'east_stair_n', minX: 26.0, maxX: 33.0, minZ: -2.8, maxZ: -2.4 },
  { id: 'east_stair_s', minX: 26.0, maxX: 33.0, minZ: 2.0, maxZ: 2.4 },
  { id: 'east_stair_back', minX: 32.6, maxX: 33.0, minZ: -2.8, maxZ: 2.4 },

  // 走廊饮水机实体碰撞体（西段北墙 x=-19.5，彻底防穿模！）
  { id: 'corridor_dispenser', minX: -19.9, maxX: -19.1, minZ: -2.4, maxZ: -1.72, height: 1.4, kind: 'furniture' },

  // 402 宿舍房间三面实体墙（拓宽至 10.4m 宽 × 7.6m 深，视野开阔贴近真实高校标准 4 人寝室布局）
  { id: 'dorm402_west', minX: -5.6, maxX: -5.2, minZ: 2.0, maxZ: 10.0 },
  { id: 'dorm402_east', minX: 5.2, maxX: 5.6, minZ: 2.0, maxZ: 10.0 },
  { id: 'dorm402_south_l', minX: -5.6, maxX: -1.4, minZ: 9.6, maxZ: 10.0 },
  { id: 'dorm402_south_r', minX: 1.4, maxX: 5.6, minZ: 9.6, maxZ: 10.0 },
  { id: 'dorm402_balcony_rail', minX: -1.4, maxX: 1.4, minZ: 9.65, maxZ: 10.0, height: 1.15, kind: 'glass' },

  // 402 室内家具碰撞体（贴靠东西两侧墙壁，留出 7.0m 宽敞中央活动空间，绝不局促！）
  { id: 'bunk_west', minX: -5.15, maxX: -3.35, minZ: 3.4, maxZ: 7.4, height: 2.1, kind: 'furniture' },
  { id: 'desk_east', minX: 3.7, maxX: 5.15, minZ: 6.0, maxZ: 8.6, height: 0.9, kind: 'furniture' },
  { id: 'sink_counter', minX: 3.95, maxX: 5.15, minZ: 3.1, maxZ: 4.9, height: 0.95, kind: 'furniture' },
];

export const CORRIDOR_EXIT_SIGNS: readonly ExitSignSpec[] = [
  // 高位安全出口灯箱（东/西 26m 端头）
  { x: 25.7, z: -0.1, y: 2.82, rotY: -Math.PI / 2, text: '安全出口 EXIT ➔' },
  { x: -25.7, z: -0.1, y: 2.82, rotY: Math.PI / 2, text: '⬅ EXIT 安全出口' },
  // 贴地 0.45m 荧光疏散指示牌（沿 52m 长走廊均匀布设，弯腰低姿与断电时清晰指引方向！）
  { x: 7.4, z: -2.35, y: 0.45, rotY: 0, text: '安全出口 ➔', lowLevel: true },
  { x: 16.8, z: -2.35, y: 0.45, rotY: 0, text: '安全出口 ➔', lowLevel: true },
  { x: 23.0, z: -2.35, y: 0.45, rotY: 0, text: '安全出口 ➔', lowLevel: true },
  { x: -6.8, z: -2.35, y: 0.45, rotY: 0, text: '⬅ 安全出口', lowLevel: true },
  { x: -16.2, z: -2.35, y: 0.45, rotY: 0, text: '⬅ 安全出口', lowLevel: true },
  { x: -23.0, z: -2.35, y: 0.45, rotY: 0, text: '⬅ 安全出口', lowLevel: true },
];

const ROOMMATE_402: InteractableSpec = {
  id: 'roommate_402',
  kind: 'roommate',
  label: '下铺熟睡室友（快叫醒！）',
  x: -3.1,
  z: 5.4,
  y: 0.72,
};

export const SCENARIOS: readonly ScenarioConfig[] = [
  {
    id: 'corridor_escape',
    index: 1,
    name: '4号宿舍楼 4F · 凌晨火场逃生实景',
    clockText: '02:15',
    difficulty: '真实高压演练',
    summary: '凌晨 02:15，402 门外楼道里违规充电的电瓶车起火、跳闸断电，浓烟正在压下来。先报警、叫醒室友，开门前试门把手；火还小就断电扑灭再走楼梯，火大了就退回房间关门封缝、到阳台等救援。',
    realLesson: '核心要点：先报警讲清位置 → 叫醒室友 → 试门把手防开门扑火 → 低姿避烟、不坐电梯 → 小火可断电扑救，火大立即撤离或关门封缝待援',
    objectiveBrief: '报警 + 叫醒室友 + 湿巾 → 试 402 门把手 → 判断火势：小火断电扑灭走楼梯 / 火大退回封门待援',
    defaultSeed: 20261191,
    smokeDescentRate: 0.022,
    initialSmokeY: 3.05,
    powerOutageAtSec: 18,
    spawn: { x: 0, z: 7.6, yaw: 0 },
    winGoal: 'reach_exit',
    doors: [
      { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 27, role: 'dorm' },
      { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 32, role: 'elevator' },
      { id: 'door_404_hot', label: '404 起火寝室门', x: -9.2, z: -2.36, width: 1.5, axis: 'x', isHot: true, hotTempC: 94, role: 'hot_room' },
      { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 26.0, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 24, role: 'east_exit' },
      {
        id: 'door_west_exit',
        label: '西侧楼梯门（杂物锁堵！）',
        x: -26.0,
        z: -0.1,
        width: 1.8,
        axis: 'z',
        isHot: false,
        hotTempC: 26,
        role: 'west_exit',
        blockedByClutter: true,
      },
    ],
    fires: [
      { id: 'fire_east_hall', label: '楼道违规充电电瓶车起火', x: 16.2, z: -0.1, radius: 2.35, intensity: 0.52, extinguishable: true, electrical: true },
    ],
    interactables: [
      ROOMMATE_402,
      { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾', x: 3.85, z: 4.0, y: 0.95 },
      { id: 'alarm_hall', kind: 'alarm_box', label: '手动火灾报警按钮', x: -4.6, z: -2.25, y: 1.35 },
      { id: 'ext_hall', kind: 'extinguisher', label: '干粉灭火器（走廊消防箱）', x: 6.2, z: -2.15, y: 0.6 },
      { id: 'breaker_hall', kind: 'breaker_box', label: '4F 走廊配电总闸箱', x: 10.4, z: -2.25, y: 1.35 },
      { id: 'water_hall', kind: 'water_bucket', label: '走廊接水盆（切勿直接泼带电火！）', x: 10.8, z: 1.45, y: 0.35 },
      { id: 'neighbor_403', kind: 'neighbor_403', label: '403 寝室门（室内拍门求救！）', x: 12.8, z: 1.9, y: 1.2 },
      { id: 'window_402', kind: 'balcony_window', label: '402 阳台透气窗', x: 0, z: 9.5, y: 1.3 },
    ],
  },
  {
    id: 'hot_door_detour',
    index: 2,
    name: '场景 2 · 断电高温火门抉择',
    clockText: '03:40',
    difficulty: '进阶浓烟',
    summary: '走廊突发跳闸断电且浓烟压顶，东侧楼梯门已发烫不可推开。先报警，借手电和贴地绿灯辨向，改道西侧防烟楼梯撤离。',
    realLesson: '核心要点：先报警；断电黑暗中借手电与贴地绿灯辨向；开门前必试门把手，烫手立即改道',
    objectiveBrief: '报警 + 叫醒室友 + 湿巾 → 避开发烫的东侧楼梯门 → 改走西侧安全楼梯',
    defaultSeed: 20261192,
    smokeDescentRate: 0.02,
    initialSmokeY: 3.0,
    powerOutageAtSec: 10,
    spawn: { x: 0, z: 7.6, yaw: 0 },
    winGoal: 'reach_exit',
    doors: [
      { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 31, role: 'dorm' },
      { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 38, role: 'elevator' },
      { id: 'door_east_exit', label: '东侧疏散门（门后烈火！）', x: 26.0, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 92, role: 'east_exit' },
      { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -26.0, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 26, role: 'west_exit' },
    ],
    fires: [
      { id: 'fire_west_hall', label: '走廊杂物猛烈初火', x: -15.5, z: -0.2, radius: 1.9, intensity: 0.45, extinguishable: true },
      { id: 'fire_east_near', label: '东侧漫延火舌', x: 21.5, z: 0.9, radius: 1.4, intensity: 0.6, extinguishable: true },
    ],
    interactables: [
      ROOMMATE_402,
      { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾', x: 3.85, z: 4.0, y: 0.95 },
      { id: 'alarm_hall', kind: 'alarm_box', label: '手动火灾报警按钮', x: -4.6, z: -2.25, y: 1.35 },
      { id: 'ext_hall', kind: 'extinguisher', label: '干粉灭火器（走廊消防箱）', x: 6.2, z: -2.15, y: 0.6 },
      { id: 'breaker_hall', kind: 'breaker_box', label: '4F 走廊配电总闸箱', x: 10.4, z: -2.25, y: 1.35 },
      { id: 'neighbor_403', kind: 'neighbor_403', label: '403 寝室门（室内拍门求救！）', x: 12.8, z: 1.9, y: 1.2 },
      { id: 'window_402', kind: 'balcony_window', label: '402 阳台透气窗', x: 0, z: 9.5, y: 1.3 },
    ],
  },
  {
    id: 'shelter_in_place',
    index: 3,
    name: '场景 3 · 烈火封门·固守待援',
    clockText: '04:10',
    difficulty: '生死决策',
    summary: '402 房门门把手烫手，门外已全面燃烧。绝不可开门硬冲——关门、叫醒室友、湿毛巾封堵门缝，报警后到阳台呼救并挥手电示意位置。',
    realLesson: '核心要点：门把手烫手时绝不开门；关紧房门湿布堵缝，报警并在阳台或窗口呼救、夜间用手电示意，切勿跳楼',
    objectiveBrief: '试 402 门把手（烫手！）→ 报警 + 叫醒室友 + 湿巾封门缝 → 阳台呼救示意',
    defaultSeed: 20261193,
    smokeDescentRate: 0.018,
    initialSmokeY: 3.15,
    powerOutageAtSec: 16,
    spawn: { x: 0, z: 7.6, yaw: 0 },
    winGoal: 'shelter_rescue',
    doors: [
      { id: 'door_402', label: '402 宿舍门（门外轰燃！）', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: true, hotTempC: 96, role: 'dorm' },
      { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: true, hotTempC: 88, role: 'elevator' },
      { id: 'door_east_exit', label: '东侧疏散门', x: 26.0, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 94, role: 'east_exit' },
      { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -26.0, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 90, role: 'west_exit' },
    ],
    fires: [
      { id: 'fire_outside_door', label: '门外走廊全面猛烈燃烧', x: 0, z: -0.2, radius: 2.6, intensity: 1.0, extinguishable: false },
    ],
    interactables: [
      ROOMMATE_402,
      { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾与床单', x: 3.85, z: 4.0, y: 0.95 },
      { id: 'window_402', kind: 'balcony_window', label: '402 阳台上风口 · 开窗呼救 119', x: 0, z: 9.5, y: 1.3 },
    ],
  },
  {
    id: 'mystery_drill',
    index: 4,
    name: '随机演练 · 火情每局不同',
    clockText: '??:??',
    difficulty: '随机火情',
    summary: '每局随机生成未知火情：可能是小火可扑、东梯发烫、门外已全面燃烧，或火势已近失控。背不出标准答案，只能靠试门、观察和判断。',
    realLesson: '核心要点：先报警，再逐门试温、观察火势；小火可控才扑救，火大立即改道或关门封缝待援',
    objectiveBrief: '火情未知！先报警、叫醒室友，再试 402 门把手判断撤离还是固守',
    defaultSeed: 20261199,
    smokeDescentRate: 0.02,
    initialSmokeY: 3.05,
    powerOutageAtSec: 13,
    spawn: { x: 0, z: 7.6, yaw: 0 },
    winGoal: 'reach_exit', // 实际开局由随机种子决定 reach_exit 或 shelter_rescue！
    doors: [
      { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 28, role: 'dorm' },
      { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 34, role: 'elevator' },
      { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 26.0, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 25, role: 'east_exit' },
      { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -26.0, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 26, role: 'west_exit' },
    ],
    fires: [
      { id: 'fire_mystery_1', label: '走廊突发起火点', x: 16.0, z: -0.1, radius: 1.9, intensity: 0.42, extinguishable: true },
    ],
    interactables: [
      ROOMMATE_402,
      { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾', x: 3.85, z: 4.0, y: 0.95 },
      { id: 'alarm_hall', kind: 'alarm_box', label: '手动火灾报警按钮', x: -4.6, z: -2.25, y: 1.35 },
      { id: 'ext_hall', kind: 'extinguisher', label: '干粉灭火器（走廊消防箱）', x: 6.2, z: -2.15, y: 0.6 },
      { id: 'breaker_hall', kind: 'breaker_box', label: '4F 走廊配电总闸箱', x: 10.4, z: -2.25, y: 1.35 },
      { id: 'neighbor_403', kind: 'neighbor_403', label: '403 寝室门（室内拍门求救！）', x: 12.8, z: 1.9, y: 1.2 },
      { id: 'window_402', kind: 'balcony_window', label: '402 阳台透气窗', x: 0, z: 9.5, y: 1.3 },
    ],
  },
];

export function getScenarioConfig(id: ScenarioId): ScenarioConfig {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}
