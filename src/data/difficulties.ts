import type { ContractTag, DifficultyConfig, DifficultyId } from '../types/game';

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  easy: {
    id: 'easy',
    name: '简单 · 柔板',
    description: 'BPM −8，初始 DP +6，敌人属性 −25%，适合休闲听歌与熟悉机制。',
    enemyHpMult: 0.75,
    enemyAtkMult: 0.8,
    enemyCountMult: 0.9,
    bpmOffset: -8,
    initialDpOffset: 6,
    rewardMult: 0.8,
  },
  normal: {
    id: 'normal',
    name: '普通 · 行板',
    description: '标准节拍与敌方强度，推荐初次推进主线选择。',
    enemyHpMult: 1.0,
    enemyAtkMult: 1.0,
    enemyCountMult: 1.0,
    bpmOffset: 0,
    initialDpOffset: 0,
    rewardMult: 1.0,
  },
  hard: {
    id: 'hard',
    name: '困难 · 快板',
    description: 'BPM +8，敌人生命 +35%、数量 +20%，声波结晶收益 ×1.4。',
    enemyHpMult: 1.35,
    enemyAtkMult: 1.25,
    enemyCountMult: 1.2,
    bpmOffset: 8,
    initialDpOffset: -2,
    rewardMult: 1.4,
  },
  nightmare: {
    id: 'nightmare',
    name: '噩梦 · 急板',
    description: 'BPM +16，敌人生命 +75%、攻击 +55%，极限节奏压力，收益 ×2.0！',
    enemyHpMult: 1.75,
    enemyAtkMult: 1.55,
    enemyCountMult: 1.35,
    bpmOffset: 16,
    initialDpOffset: -4,
    rewardMult: 2.0,
  },
};

export const DIFFICULTY_LIST: DifficultyConfig[] = [
  DIFFICULTIES.easy,
  DIFFICULTIES.normal,
  DIFFICULTIES.hard,
  DIFFICULTIES.nightmare,
];

export const VARIATION_CONTRACTS: ContractTag[] = [
  {
    id: 'c_hp1',
    name: '共鸣强化 I',
    description: '所有敌方单位最大生命值 +35%',
    risk: 1,
    category: 'enemy',
    enemyHpMult: 1.35,
  },
  {
    id: 'c_hp2',
    name: '共鸣强化 II',
    description: '所有敌方单位最大生命值 +65%',
    risk: 2,
    category: 'enemy',
    enemyHpMult: 1.65,
  },
  {
    id: 'c_atk1',
    name: '尖啸过载',
    description: '所有敌方单位攻击力 +45%',
    risk: 2,
    category: 'enemy',
    enemyAtkMult: 1.45,
  },
  {
    id: 'c_bpm1',
    name: '疾速节拍',
    description: '全局 BPM ×1.22（敌人移动、攻击与回费同步加速）',
    risk: 2,
    category: 'rhythm',
    bpmMult: 1.22,
  },
  {
    id: 'c_bpm2',
    name: '狂乱急板',
    description: '全局 BPM ×1.40，极度考验临场反应',
    risk: 3,
    category: 'rhythm',
    bpmMult: 1.4,
  },
  {
    id: 'c_offbeat',
    name: '反拍突袭',
    description: '所有敌人改为反拍（+0.5 拍切分）出怪',
    risk: 1,
    category: 'rhythm',
    offBeatSpawns: true,
  },
  {
    id: 'c_dp',
    name: '费用枯竭',
    description: '每拍自然 DP 回复速率 −40%',
    risk: 2,
    category: 'deploy',
    dpRegenMult: 0.6,
  },
  {
    id: 'c_deploy',
    name: '精简编制',
    description: '场上同时部署干员上限 −2',
    risk: 2,
    category: 'deploy',
    deployLimitDelta: -2,
  },
  {
    id: 'c_lives',
    name: '零容错防线',
    description: '目标生命值上限锁定为 1，任何漏怪即败北',
    risk: 3,
    category: 'special',
    maxLivesCap: 1,
  },
  {
    id: 'c_boss',
    name: '终末狂暴',
    description: 'Boss 生命 +35% 且攻击 +25%',
    risk: 2,
    category: 'special',
    bossEnrage: true,
  },
];

export function getDifficultyConfig(id: DifficultyId): DifficultyConfig {
  return DIFFICULTIES[id] ?? DIFFICULTIES.normal;
}
