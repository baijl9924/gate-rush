import { MatchMetrics, TitleRule } from '../sim/types';

/**
 * 8 个贴合 AI / 显卡 / 编程极客梗的《算力突围压测体检单》称号规则。
 */
export const TITLE_RULES: readonly TitleRule[] = [
  {
    id: 'gpu_god',
    title: '满血超频之神',
    tagline: '零堆栈异常提前冲破 200 OK，GPU 风扇都被你甩出残影！',
    badgeColor: '#76B900',
    accentBg: '#12260A',
    match: (m: MatchMetrics) =>
      m.finishedOnTime && m.crashes === 0 && m.nearMisses >= 10 && m.remainingSec >= 20,
  },
  {
    id: 'zero_latency_architect',
    title: '贴墙零延迟架构师',
    tagline: '距离防火墙只有 0.1 毫秒，连杀毒雷达都没抓到你的数据包！',
    badgeColor: '#22D3EE',
    accentBg: '#092330',
    match: (m: MatchMetrics) => m.nearMisses >= 14 || m.maxCombo >= 8,
  },
  {
    id: 'loop_breaker',
    title: '死循环腾空终结者',
    tagline: '在空中优雅跳过每一只 while(true) 全息电猫，绝不栈溢出！',
    badgeColor: '#F59E0B',
    accentBg: '#2B1B08',
    match: (m: MatchMetrics) => m.glitchCatsVaulted >= 2 && m.finishedOnTime,
  },
  {
    id: 'cryo_overclocker',
    title: '液冷超频永动机',
    tagline: '狂吃液冷算力晶体，硬是把笔记本核显跑出了 H100 集群气势！',
    badgeColor: '#34D399',
    accentBg: '#09281D',
    match: (m: MatchMetrics) => m.crystalsCollected >= 5 && m.finishedOnTime,
  },
  {
    id: 'last_ms_200ok',
    title: '429 压哨绝杀王',
    tagline: '距离 HTTP 504 超时仅差几秒，最后一个 Token 惊险落盘！',
    badgeColor: '#E879F9',
    accentBg: '#261033',
    match: (m: MatchMetrics) => m.finishedOnTime && m.remainingSec <= 15,
  },
  {
    id: 'bsod_regular',
    title: '蓝屏热重启常客',
    tagline: '虽然堆栈异常触发了太多次，但你靠倔强重试硬生生跑通了！',
    badgeColor: '#FB7185',
    accentBg: '#2D1018',
    match: (m: MatchMetrics) => m.crashes >= 4,
  },
  {
    id: 'timeout_504',
    title: '504 Gateway Timeout 怨种',
    tagline: '眼看着 200 OK 量子端口就在前方，超时断开无情弹了出来…',
    badgeColor: '#EF4444',
    accentBg: '#2A0E12',
    match: (m: MatchMetrics) => !m.finishedOnTime,
  },
  {
    id: 'fullstack_token',
    title: '全栈极速 Token 侠',
    tagline: '稳健走位、丝滑避障，你的每一次推理请求都绿灯 200 OK！',
    badgeColor: '#60A5FA',
    accentBg: '#0E1F36',
    match: () => true,
  },
];

export function evaluateTitle(metrics: MatchMetrics): TitleRule {
  for (const rule of TITLE_RULES) {
    if (rule.match(metrics)) return rule;
  }
  return TITLE_RULES[TITLE_RULES.length - 1];
}
