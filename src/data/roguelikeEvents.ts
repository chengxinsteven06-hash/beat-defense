export interface RoguelikeEventChoice {
  label: string;
  description: string;
  effect: {
    goldDelta?: number;
    livesDelta?: number;
    grantRandomRelic?: boolean;
    grantRecruit?: boolean;
    promoteRandom?: boolean;
  };
}

export interface RoguelikeEventDef {
  id: string;
  title: string;
  story: string;
  choices: RoguelikeEventChoice[];
}

export const ROGUELIKE_EVENTS: RoguelikeEventDef[] = [
  {
    id: 'ev_street_busker',
    title: '废墟中的街头乐手',
    story: '一位戴着破损耳机的流浪乐手在废弃港湾拨弄着失谐的琴弦，他向你的巡演乐团点头致意。',
    choices: [
      {
        label: '邀请同行（消耗 35 源石锭）',
        description: '获得一次干员招募机会，壮大乐队阵容。',
        effect: { goldDelta: -35, grantRecruit: true },
      },
      {
        label: '切磋一曲',
        description: '随机获得一件巡演藏品。',
        effect: { grantRandomRelic: true },
      },
      {
        label: '留下补给离开',
        description: '获得 40 源石锭并恢复 1 点巡演生命。',
        effect: { goldDelta: 40, livesDelta: 1 },
      },
    ],
  },
  {
    id: 'ev_broken_amp',
    title: '过载的旧音响塔',
    story: '一座仍在微微蜂鸣的巨型音响塔立在路边，核心模块里隐约闪烁着稀有谐振器的光芒。',
    choices: [
      {
        label: '徒手拆解核心（风险）',
        description: '失去 1 点生命，但获得一件随机藏品与 45 源石锭！',
        effect: { livesDelta: -1, grantRandomRelic: true, goldDelta: 45 },
      },
      {
        label: '谨慎提取零件',
        description: '安全获得 35 源石锭。',
        effect: { goldDelta: 35 },
      },
    ],
  },
  {
    id: 'ev_rehearsal_hall',
    title: '地下排练厅',
    story: '你们发现一间隔音完好的旧排练厅，设备齐全，乐手们跃跃欲试。',
    choices: [
      {
        label: '高强度合奏特训',
        description: '随机令队内一名干员立即晋升精英 I 并提升等级！',
        effect: { promoteRandom: true },
      },
      {
        label: '短暂休整',
        description: '恢复 2 点巡演目标生命。',
        effect: { livesDelta: 2 },
      },
    ],
  },
  {
    id: 'ev_black_market',
    title: '黑市采样商',
    story: '戴着护目镜的商人掀开风衣，里面挂满了来历不明的合成器效果器与招募凭证。',
    choices: [
      {
        label: '豪掷 50 源石锭买下神秘效果器',
        description: '获得一件随机藏品。',
        effect: { goldDelta: -50, grantRandomRelic: true },
      },
      {
        label: '变卖多余样本',
        description: '直接获得 60 源石锭。',
        effect: { goldDelta: 60 },
      },
    ],
  },
  {
    id: 'ev_echo_fountain',
    title: '回响共鸣泉',
    story: '蓝色的声波光粒在池面上以完美的 120 BPM 荡漾，让人心神宁静。',
    choices: [
      {
        label: '聆听调音',
        description: '恢复 2 点生命并获得 20 源石锭。',
        effect: { livesDelta: 2, goldDelta: 20 },
      },
      {
        label: '将乐器浸入共鸣泉',
        description: '随机精英化一名干员。',
        effect: { promoteRandom: true },
      },
    ],
  },
  {
    id: 'ev_stray_signal',
    title: '失落的招募频段',
    story: '通讯器捕捉到一段微弱的求援旋律，附近似乎有一位走散的干员。',
    choices: [
      {
        label: '循声搜救',
        description: '免费招募一名新干员加入巡演编队！',
        effect: { grantRecruit: true },
      },
      {
        label: '记录频段继续前进',
        description: '获得 45 源石锭。',
        effect: { goldDelta: 45 },
      },
    ],
  },
];
