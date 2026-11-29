export type ScenarioId = 'corridor_escape' | 'hot_door_detour' | 'shelter_in_place';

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
  role: 'dorm' | 'east_exit' | 'west_exit' | 'elevator';
  initiallyLocked?: boolean;
}

export interface FireSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  intensity: number; // 0..1
  extinguishable: boolean;
}

export interface InteractableSpec {
  id: string;
  kind: 'sink_towel' | 'alarm_box' | 'extinguisher' | 'balcony_window';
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
  spawn: { x: number; z: number; yaw: number };
  winGoal: 'reach_exit' | 'shelter_rescue';
  doors: DoorSpec[];
  fires: FireSpec[];
  interactables: InteractableSpec[];
}

/**
 * 大学 4 层宿舍楼真实建筑平面布局（所有 3 个场景共用高精度 3D 校园楼层）：
 * - 宿舍 402 房间：X ∈ [-4.5, 4.5], Z ∈ [2.2, 9.8]（含阳台南窗 Z=9.8、洗手台在东墙 X=4.0、房门在北墙 X=0, Z=2.2）
 * - 主疏散走廊：X ∈ [-15.2, 15.2], Z ∈ [-2.4, 2.2]（宽 4.6m，视野与走位宽敞不卡墙！）
 * - 电梯厅陷阱：北墙正中 X ∈ [-2.4, 2.4], Z = -2.4（极具诱惑力但火场绝对禁用！）
 * - 东侧安全疏散楼梯门：X = 15.0, Z = -0.1
 * - 西侧防烟疏散楼梯门：X = -15.0, Z = -0.1
 */
export const DORM_FLOOR_WALLS: readonly WallRect[] = [
  // 外围北墙（留出电梯厅门框 X ∈ [-1.2, 1.2]）
  { id: 'north_left', minX: -15.6, maxX: -1.2, minZ: -2.8, maxZ: -2.4 },
  { id: 'north_right', minX: 1.2, maxX: 15.6, minZ: -2.8, maxZ: -2.4 },
  // 电梯井封闭背墙（防止穿模进入井道）
  { id: 'elevator_back', minX: -1.6, maxX: 1.6, minZ: -4.2, maxZ: -3.8 },
  { id: 'elevator_l', minX: -1.6, maxX: -1.2, minZ: -4.2, maxZ: -2.4 },
  { id: 'elevator_r', minX: 1.2, maxX: 1.6, minZ: -4.2, maxZ: -2.4 },

  // 走廊南墙（隔开 401 / 402 / 403，留出 402 房门通道 X ∈ [-0.85, 0.85]）
  { id: 'corridor_south_l', minX: -15.6, maxX: -0.85, minZ: 2.0, maxZ: 2.4 },
  { id: 'corridor_south_r', minX: 0.85, maxX: 15.6, minZ: 2.0, maxZ: 2.4 },

  // 东侧与西侧楼梯间端墙（留出 1.8m 安全出口门洞 Z ∈ [-1.0, 0.8]）
  { id: 'west_top', minX: -15.6, maxX: -15.2, minZ: -2.8, maxZ: -1.0 },
  { id: 'west_bot', minX: -15.6, maxX: -15.2, minZ: 0.8, maxZ: 2.4 },
  { id: 'east_top', minX: 15.2, maxX: 15.6, minZ: -2.8, maxZ: -1.0 },
  { id: 'east_bot', minX: 15.2, maxX: 15.6, minZ: 0.8, maxZ: 2.4 },

  // 东/西楼梯间外部封底（穿过安全门触发胜利）
  { id: 'west_stair_back', minX: -17.6, maxX: -17.2, minZ: -2.8, maxZ: 2.4 },
  { id: 'east_stair_back', minX: 17.2, maxX: 17.6, minZ: -2.8, maxZ: 2.4 },

  // 402 宿舍房间三面实体墙
  { id: 'dorm402_west', minX: -4.8, maxX: -4.4, minZ: 2.0, maxZ: 10.0 },
  { id: 'dorm402_east', minX: 4.4, maxX: 4.8, minZ: 2.0, maxZ: 10.0 },
  { id: 'dorm402_south_l', minX: -4.8, maxX: -1.4, minZ: 9.6, maxZ: 10.0 },
  { id: 'dorm402_south_r', minX: 1.4, maxX: 4.8, minZ: 9.6, maxZ: 10.0 },
  { id: 'dorm402_balcony_rail', minX: -1.4, maxX: 1.4, minZ: 9.65, maxZ: 10.0, height: 1.15, kind: 'glass' },

  // 402 室内家具碰撞体（左墙上下铺床架 + 书桌 + 东墙洗手台，留出宽敞中央通道）
  { id: 'bunk_west', minX: -4.35, maxX: -2.55, minZ: 3.4, maxZ: 7.4, height: 2.1, kind: 'furniture' },
  { id: 'desk_east', minX: 2.9, maxX: 4.35, minZ: 6.0, maxZ: 8.6, height: 0.9, kind: 'furniture' },
  { id: 'sink_counter', minX: 3.15, maxX: 4.35, minZ: 3.1, maxZ: 4.9, height: 0.95, kind: 'furniture' },
];

export const CORRIDOR_EXIT_SIGNS: readonly ExitSignSpec[] = [
  // 高位安全出口灯箱
  { x: 14.9, z: -0.1, y: 2.55, rotY: -Math.PI / 2, text: '安全出口 EXIT ➔' },
  { x: -14.9, z: -0.1, y: 2.55, rotY: Math.PI / 2, text: '⬅ EXIT 安全出口' },
  // 贴地 0.45m 荧光疏散指示牌（弯腰低姿时清晰指引方向！）
  { x: 5.5, z: -2.35, y: 0.45, rotY: 0, text: '安全出口 ➔', lowLevel: true },
  { x: 11.2, z: -2.35, y: 0.45, rotY: 0, text: '安全出口 ➔', lowLevel: true },
  { x: -5.5, z: -2.35, y: 0.45, rotY: 0, text: '⬅ 安全出口', lowLevel: true },
  { x: -11.2, z: -2.35, y: 0.45, rotY: 0, text: '⬅ 安全出口', lowLevel: true },
];

export const SCENARIOS: readonly ScenarioConfig[] = [
  {
    id: 'corridor_escape',
    index: 1,
    name: '场景 1 · 凌晨走廊初起火',
    clockText: '02:15',
    difficulty: '标准实战',
    summary: '402 室外的走廊电瓶冒烟起火！先浸湿毛巾、测门温确认安全后低姿穿烟，拉响火警并扑灭阻路初火，从东侧安全楼梯逃生。',
    realLesson: '核心要点：浸湿毛巾 → 先试门温 → 低姿弯腰贴地走 → 干粉灭火器「提拔握压」 → 严禁乘电梯',
    objectiveBrief: '浸湿毛巾 → 测 402 门温 → 低姿出廊 → 灭初火 → 冲向东/西安全楼梯',
    defaultSeed: 20261191,
    smokeDescentRate: 0.024,
    initialSmokeY: 2.45,
    spawn: { x: 0, z: 7.2, yaw: 0 }, // 面向北（朝 402 房门与走廊）
    winGoal: 'reach_exit',
    doors: [
      { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 27, role: 'dorm' },
      { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 32, role: 'elevator' },
      { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 15.2, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 24, role: 'east_exit' },
      { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -15.2, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 25, role: 'west_exit' },
    ],
    fires: [
      { id: 'fire_east_hall', label: '违规充电电瓶初起火', x: 9.2, z: -0.1, radius: 1.9, intensity: 1.0, extinguishable: true },
    ],
    interactables: [
      { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾', x: 3.1, z: 4.0, y: 0.95 },
      { id: 'alarm_hall', kind: 'alarm_box', label: '手动火灾报警按钮', x: -3.2, z: -2.25, y: 1.35 },
      { id: 'ext_hall', kind: 'extinguisher', label: '干粉灭火器（走廊消防箱）', x: 4.6, z: -2.15, y: 0.6 },
      { id: 'window_402', kind: 'balcony_window', label: '402 阳台透气窗', x: 0, z: 9.5, y: 1.3 },
    ],
  },
  {
    id: 'hot_door_detour',
    index: 2,
    name: '场景 2 · 高温火门生死抉择',
    clockText: '03:40',
    difficulty: '进阶浓烟',
    summary: '浓烟急剧下压！东侧楼梯间已被大火引燃，防火门滚烫达 92°C！千万先试门温防轰燃，迅速改道扑灭西侧初火突围！',
    realLesson: '核心要点：推门前必用手背测温！遇高温门绝不盲目推开（否则触发轰燃爆燃），果断转备用疏散通道',
    objectiveBrief: '浸湿毛巾 → 测门温避开 92°C 东侧高温火门 → 灭火突围西侧防烟楼梯',
    defaultSeed: 20261192,
    smokeDescentRate: 0.042,
    initialSmokeY: 2.1,
    spawn: { x: 0, z: 7.2, yaw: 0 },
    winGoal: 'reach_exit',
    doors: [
      { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 31, role: 'dorm' },
      { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 38, role: 'elevator' },
      { id: 'door_east_exit', label: '东侧疏散门（门后烈火！）', x: 15.2, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 92, role: 'east_exit' },
      { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -15.2, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 26, role: 'west_exit' },
    ],
    fires: [
      { id: 'fire_west_hall', label: '走廊杂物起火点', x: -9.0, z: -0.2, radius: 1.85, intensity: 1.0, extinguishable: true },
      { id: 'fire_east_near', label: '东侧漫延火舌', x: 12.6, z: 0.9, radius: 1.4, intensity: 0.85, extinguishable: true },
    ],
    interactables: [
      { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾', x: 3.1, z: 4.0, y: 0.95 },
      { id: 'alarm_hall', kind: 'alarm_box', label: '手动火灾报警按钮', x: -3.2, z: -2.25, y: 1.35 },
      { id: 'ext_hall', kind: 'extinguisher', label: '干粉灭火器（走廊消防箱）', x: 4.6, z: -2.15, y: 0.6 },
      { id: 'window_402', kind: 'balcony_window', label: '402 阳台透气窗', x: 0, z: 9.5, y: 1.3 },
    ],
  },
  {
    id: 'shelter_in_place',
    index: 3,
    name: '场景 3 · 烈火封门·固守待援',
    clockText: '04:10',
    difficulty: '生死决策',
    summary: '90% 的人会做错的火场铁律！走廊已全面轰燃，402 房门滚烫达 96°C！绝不可冲出门外——浸湿毛巾封堵门缝，退守阳台拨打 119 呼救！',
    realLesson: '核心要点：当门体发烫/门外浓烟滚滚时，盲目硬冲生还率极低！正确做法：退回室内→湿毛巾封门缝→阳台上风口挥手呼救待援',
    objectiveBrief: '试 402 门温(96°C!) → 洗手台浸湿毛巾 → 封堵 402 门缝 → 阳台开窗呼救 119 坚持待援',
    defaultSeed: 20261193,
    smokeDescentRate: 0.036,
    initialSmokeY: 2.3,
    spawn: { x: 0, z: 7.2, yaw: 0 },
    winGoal: 'shelter_rescue',
    doors: [
      { id: 'door_402', label: '402 宿舍门（门外轰燃！）', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: true, hotTempC: 96, role: 'dorm' },
      { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: true, hotTempC: 88, role: 'elevator' },
      { id: 'door_east_exit', label: '东侧疏散门', x: 15.2, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 94, role: 'east_exit' },
      { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -15.2, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 90, role: 'west_exit' },
    ],
    fires: [
      { id: 'fire_outside_door', label: '门外走廊全面猛烈燃烧', x: 0, z: -0.2, radius: 2.6, intensity: 1.0, extinguishable: false },
    ],
    interactables: [
      { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾与床单', x: 3.1, z: 4.0, y: 0.95 },
      { id: 'window_402', kind: 'balcony_window', label: '402 阳台上风口 · 开窗呼救 119', x: 0, z: 9.5, y: 1.3 },
    ],
  },
];

export function getScenarioConfig(id: ScenarioId): ScenarioConfig {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}
