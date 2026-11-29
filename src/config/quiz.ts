/**
 * 演练前 / 后小测：同样 5 个知识点、换不同情景，用来衡量「玩一局之后是否真的学会」。
 * 知识点依据见 README「规则 → 官方出处」表。
 */
export type QuizKnowledgeId = 'k_call' | 'k_door' | 'k_smoke' | 'k_ebike' | 'k_blocked';

export interface QuizQuestion {
  id: string;
  knowledge: QuizKnowledgeId;
  stem: string;
  options: string[];
  answer: number;
  explain: string;
}

export const QUIZ_KNOWLEDGE_LABEL: Record<QuizKnowledgeId, string> = {
  k_call: '报警讲清位置',
  k_door: '开门前试门',
  k_smoke: '浓烟中的姿势',
  k_ebike: '电动车 / 电器起火',
  k_blocked: '路被封住怎么办',
};

export const PRE_QUIZ: readonly QuizQuestion[] = [
  {
    id: 'pre_call',
    knowledge: 'k_call',
    stem: '凌晨发现宿舍楼道起火，你拨通了 119，最应该先说什么？',
    options: [
      '“着火了！快来！”',
      '“几号楼几层几号房、什么东西着火、有没有人被困、我的电话”',
      '先描述自己有多害怕，让接警员安慰',
      '先挂掉，等火灭了再打',
    ],
    answer: 1,
    explain: '报警要讲清详细地址（楼栋、楼层、房号）、起火物、有无人员被困，并留下电话。',
  },
  {
    id: 'pre_door',
    knowledge: 'k_door',
    stem: '听到火警准备离开宿舍，打开房门之前应该先做什么？',
    options: [
      '直接用力拉开门冲出去',
      '用手背碰一下门把手和门的上部，烫手就不要开门',
      '先从门缝往外吹气看看烟',
      '踹开门最快',
    ],
    answer: 1,
    explain: '门变热、烫手说明门外有大火，开门会让火焰和浓烟直接扑进来。',
  },
  {
    id: 'pre_smoke',
    knowledge: 'k_smoke',
    stem: '走廊里烟已经压到头部高度，你应该怎样通过？',
    options: [
      '站直快跑，越快越好',
      '屏住呼吸站着走',
      '弯腰低姿、用湿毛巾捂住口鼻，沿墙往安全出口走',
      '躲进没有窗户的卫生间',
    ],
    answer: 2,
    explain: '烟气上浮，越靠近地面空气越好；湿毛巾能挡住部分颗粒，但挡不住一氧化碳，只能减缓伤害。',
  },
  {
    id: 'pre_ebike',
    knowledge: 'k_ebike',
    stem: '楼道里一辆正在充电的电动车刚开始冒烟起火，下面哪种做法错误？',
    options: [
      '大声提醒周围人并拨打 119',
      '在确保安全时先切断电源',
      '没断电就端一盆水泼上去',
      '火势变大立刻撤离，不要恋战',
    ],
    answer: 2,
    explain: '电器起火不能在带电时泼水，防止触电。电动车从冒烟到猛烈燃烧可能只要几十秒，火大要立即撤离。',
  },
  {
    id: 'pre_blocked',
    knowledge: 'k_blocked',
    stem: '门把手烫手、门外走廊已被大火封住，你被困在 6 楼宿舍，应该怎么做？',
    options: [
      '用床单结绳从 6 楼往下爬',
      '直接从阳台跳下去',
      '关紧房门、用湿毛巾堵住门缝，报警后到阳台或窗口呼救示意',
      '打开门冲过火海',
    ],
    answer: 2,
    explain: '无法撤离时，关门、湿物堵缝，到阳台或窗口呼救，夜间用手电示意，等待救援，切勿跳楼。',
  },
];

export const POST_QUIZ: readonly QuizQuestion[] = [
  {
    id: 'post_call',
    knowledge: 'k_call',
    stem: '室友在电话里对 119 说了下面哪句话，最能帮消防员快速找到你们？',
    options: [
      '“我们学校着火了”',
      '“快点快点，火好大”',
      '“3 号宿舍楼 5 层 512，楼道里电动车着火，房间里 3 个人，电话 139xxxx”',
      '“你们自己过来看就知道了”',
    ],
    answer: 2,
    explain: '楼栋、楼层、房号、起火物、被困人数、联系电话——讲得越清楚，救援越快。',
  },
  {
    id: 'post_door',
    knowledge: 'k_door',
    stem: '你摸到楼梯间的防火门门把手发烫，下一步应该？',
    options: [
      '用衣服包住手把门拉开',
      '不要开这扇门，改走另一侧楼梯或退回房间',
      '先开一条缝看看',
      '用脚踢开门',
    ],
    answer: 1,
    explain: '门烫说明门后有火，开门（哪怕一条缝）都可能让火焰和高温烟气扑出来。',
  },
  {
    id: 'post_smoke',
    knowledge: 'k_smoke',
    stem: '关于浓烟，下面哪种说法是对的？',
    options: [
      '湿毛巾能过滤掉所有有毒气体，捂着就安全',
      '浓烟往上飘，弯腰低姿能呼吸到相对干净的空气',
      '烟只是看不清，不会伤人',
      '在浓烟里应该大口深呼吸保持体力',
    ],
    answer: 1,
    explain: '火场浓烟含有毒气体，吸入一口就可能失去行动能力。弯腰低姿 + 湿毛巾捂口鼻，尽快离开烟区。',
  },
  {
    id: 'post_ebike',
    knowledge: 'k_ebike',
    stem: '楼道电动车电池起火，已经蹿出大火、浓烟滚滚，你手边有一具灭火器，应该？',
    options: [
      '一定要把火扑灭再走',
      '火势已大：立即撤离、关门阻烟并报警，不要恋战',
      '去接一盆水泼上去',
      '回宿舍拿手机拍视频',
    ],
    answer: 1,
    explain: '小火可控才扑救，火大快逃。一具灭火器只够扑灭初起小火，锂电池火还容易反复复燃。',
  },
  {
    id: 'post_blocked',
    knowledge: 'k_blocked',
    stem: '楼道已被火封住，你决定在宿舍等待救援，下列哪项做法不对？',
    options: [
      '关紧房门，用湿毛巾、床单塞住门缝',
      '拨打 119 报清位置',
      '躲进没有窗户的卫生间，不让人看见',
      '到阳台或窗口，用手电或鲜艳衣物示意',
    ],
    answer: 2,
    explain: '没有外窗的卫生间容易缺氧，救援人员也难发现你。应选择有窗、容易被看见的阳台或窗口。',
  },
];

export interface QuizResult {
  score: number;
  correct: boolean[];
  at: string;
}

export interface QuizRecord {
  pre?: QuizResult;
  post?: QuizResult;
}

const QUIZ_STORAGE_KEY = 'smoke_escape_quiz_v1';

export function loadQuizRecord(): QuizRecord {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(QUIZ_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as QuizRecord;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveQuizRecord(rec: QuizRecord): void {
  try {
    window.localStorage.setItem(QUIZ_STORAGE_KEY, JSON.stringify(rec));
  } catch {
    // 忽略隐私模式存储限制
  }
}

/** 生成一行可直接粘贴到表格的实测记录（制表符分隔） */
export function buildQuizTsvRow(
  rec: QuizRecord,
  run: { ending: string; score: number; survived: boolean; retries: number; called119: boolean } | null
): string {
  const fmt = (r?: QuizResult) => (r ? `${r.score}/5` : '-');
  const bits = (r?: QuizResult) => (r ? r.correct.map((c) => (c ? '1' : '0')).join('') : '-');
  return [
    new Date().toISOString().slice(0, 16).replace('T', ' '),
    fmt(rec.pre),
    fmt(rec.post),
    bits(rec.pre),
    bits(rec.post),
    run ? run.ending : '-',
    run ? String(run.score) : '-',
    run ? (run.survived ? '生还' : '遇险') : '-',
    run ? String(run.retries) : '-',
    run ? (run.called119 ? '已报警' : '未报警') : '-',
  ].join('\t');
}

export const QUIZ_TSV_HEADER = ['时间', '前测', '后测', '前测逐题', '后测逐题', '结局', '规范分', '结果', '回溯次数', '是否报警'].join('\t');
