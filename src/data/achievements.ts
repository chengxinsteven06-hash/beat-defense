import type { SaveData } from '../types/game';
import { STAGES } from './maps';

export interface AchievementDef {
  id: string;
  name: string;
  icon: string;
  description: string;
  reward: number;
  check: (save: SaveData) => boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'ach_first_clear',
    name: '初试啼声',
    icon: '🎵',
    description: '首次通关任意主线关卡。',
    reward: 80,
    check: (s) => s.stats.totalStagesCleared >= 1,
  },
  {
    id: 'ach_ch1_boss',
    name: '港湾终响',
    icon: '⚓',
    description: '击败第一章 Boss【节拍粉碎者】（通关 1-8）。',
    reward: 180,
    check: (s) => (s.stageRecords['1-8']?.stars ?? 0) >= 1,
  },
  {
    id: 'ach_ch2_boss',
    name: '灰烬谢幕',
    icon: '🔥',
    description: '击败第二章 Boss【失谐指挥官】（通关 2-8）。',
    reward: 240,
    check: (s) => (s.stageRecords['2-8']?.stars ?? 0) >= 1,
  },
  {
    id: 'ach_ch3_boss',
    name: '终末节拍',
    icon: '👑',
    description: '击败第三章最终 Boss【终末节拍机】（通关 3-8）。',
    reward: 400,
    check: (s) => (s.stageRecords['3-8']?.stars ?? 0) >= 1,
  },
  {
    id: 'ach_stars_18',
    name: '三连音新星',
    icon: '⭐',
    description: '主线累计获得 18 颗星。',
    reward: 150,
    check: (s) => Object.values(s.stageRecords).reduce((a, r) => a + r.stars, 0) >= 18,
  },
  {
    id: 'ach_stars_48',
    name: '完美交响',
    icon: '🌟',
    description: '主线累计获得 48 颗星。',
    reward: 320,
    check: (s) => Object.values(s.stageRecords).reduce((a, r) => a + r.stars, 0) >= 48,
  },
  {
    id: 'ach_all_stars',
    name: '殿堂指挥家',
    icon: '🏆',
    description: '全部 24 关达成 3 星通关（72/72 星）！',
    reward: 800,
    check: (s) => Object.values(s.stageRecords).reduce((a, r) => a + r.stars, 0) >= STAGES.length * 3,
  },
  {
    id: 'ach_perfect_1',
    name: '踩准节拍',
    icon: '⚡',
    description: '首次手动卡拍触发 PERFECT 技能。',
    reward: 80,
    check: (s) => s.stats.totalPerfectSkills >= 1,
  },
  {
    id: 'ach_perfect_25',
    name: '人体节拍器',
    icon: '🎯',
    description: '累计触发 25 次 PERFECT 卡拍技能。',
    reward: 220,
    check: (s) => s.stats.totalPerfectSkills >= 25,
  },
  {
    id: 'ach_kills_100',
    name: '音浪清道夫',
    icon: '⚔',
    description: '累计击破 100 名失谐敌人。',
    reward: 100,
    check: (s) => s.stats.totalKills >= 100,
  },
  {
    id: 'ach_kills_1000',
    name: '静音终结者',
    icon: '💥',
    description: '累计击破 1000 名失谐敌人。',
    reward: 300,
    check: (s) => s.stats.totalKills >= 1000,
  },
  {
    id: 'ach_risk_5',
    name: '变奏挑战者',
    icon: '🔥',
    description: '在变奏合约总风险 ≥ 5 级下取得胜利。',
    reward: 200,
    check: (s) => s.stats.highestRiskCleared >= 5,
  },
  {
    id: 'ach_risk_10',
    name: '危机合约大师',
    icon: '☠',
    description: '在变奏合约总风险 ≥ 10 级下取得胜利。',
    reward: 450,
    check: (s) => s.stats.highestRiskCleared >= 10,
  },
  {
    id: 'ach_rogue_clear',
    name: '无尽巡演冠军',
    icon: '🎲',
    description: '首次完整通关集成战略「无尽巡演」全部 3 层。',
    reward: 380,
    check: (s) => s.stats.roguelikeClears >= 1,
  },
  {
    id: 'ach_endless_5',
    name: '节奏耐力赛',
    icon: '♾',
    description: '无尽模式坚持至第 5 波以上。',
    reward: 180,
    check: (s) => s.endlessBestWave >= 5,
  },
  {
    id: 'ach_endless_12',
    name: '超频狂想曲',
    icon: '🚀',
    description: '无尽模式坚持至第 12 波以上。',
    reward: 400,
    check: (s) => s.endlessBestWave >= 12,
  },
  {
    id: 'ach_daily_1',
    name: '每日练琴',
    icon: '📅',
    description: '首次通关每日挑战曲目。',
    reward: 160,
    check: (s) => Object.keys(s.dailyRecords).length >= 1,
  },
  {
    id: 'ach_full_band',
    name: '全明星乐团',
    icon: '🎸',
    description: '解锁全部 12 名干员。',
    reward: 350,
    check: (s) => Object.values(s.operators).every((o) => o.unlocked),
  },
  {
    id: 'ach_elite_1',
    name: '首次精英化',
    icon: '✨',
    description: '将任意一名干员晋升至精英 I 并解锁第二技能。',
    reward: 200,
    check: (s) => Object.values(s.operators).some((o) => o.elite >= 1),
  },
  {
    id: 'ach_relics_8',
    name: '器材收藏家',
    icon: '🎛',
    description: '在图鉴中发现 8 件以上巡演藏品。',
    reward: 220,
    check: (s) => s.discoveredRelics.length >= 8,
  },
];

export function evaluateAchievements(save: SaveData): AchievementDef[] {
  const newlyUnlocked: AchievementDef[] = [];
  for (const ach of ACHIEVEMENTS) {
    if (save.achievements[ach.id]) continue;
    if (ach.check(save)) {
      save.achievements[ach.id] = true;
      save.currency += ach.reward;
      newlyUnlocked.push(ach);
    }
  }
  return newlyUnlocked;
}
