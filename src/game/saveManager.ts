import type {
  BattleResult,
  DifficultyId,
  OperatorProgress,
  SaveData,
  ScaleType,
} from '../types/game';
import { OPERATOR_LIST, STARTER_OPERATOR_IDS } from '../data/operators';

const SAVE_KEY = 'beat_defense_save_v1';

const GRADE_RANK: Record<'S' | 'A' | 'B' | 'C', number> = { S: 4, A: 3, B: 2, C: 1 };
const DIFF_RANK: Record<DifficultyId, number> = { easy: 1, normal: 2, hard: 3, nightmare: 4 };

export function createDefaultSave(): SaveData {
  const operators: Record<string, OperatorProgress> = {};
  for (const op of OPERATOR_LIST) {
    operators[op.id] = {
      unlocked: op.unlockCost === 0,
      level: 1,
      exp: 0,
      elite: 0,
      selectedSkill: 1,
    };
  }

  return {
    version: 1,
    currency: 200,
    operators,
    squad: [...STARTER_OPERATOR_IDS].filter((id) => operators[id]?.unlocked).slice(0, 8),
    stageRecords: {},
    unlockedScales: ['major', 'minor', 'pentatonic'],
    endlessBestWave: 0,
    endlessBestScore: 0,
    dailyRecords: {},
    achievements: {},
    discoveredEnemies: ['grunt', 'runner'],
    discoveredRelics: [],
    stats: {
      totalKills: 0,
      totalPerfectSkills: 0,
      totalStagesCleared: 0,
      roguelikeClears: 0,
      highestRiskCleared: 0,
    },
    settings: {
      masterVolume: 0.75,
      sfxVolume: 0.85,
      backingVolume: 0.42,
      muted: false,
      autoSkillDefault: false,
      showDamageNumbers: true,
      screenShake: true,
    },
  };
}

export class SaveManager {
  data: SaveData;

  constructor() {
    this.data = this.load();
  }

  private getStorage(): Storage | null {
    try {
      return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      return null;
    }
  }

  load(): SaveData {
    const def = createDefaultSave();
    const storage = this.getStorage();
    if (!storage) return def;

    try {
      const raw = storage.getItem(SAVE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const merged: SaveData = {
        ...def,
        ...parsed,
        operators: { ...def.operators, ...(parsed.operators ?? {}) },
        stageRecords: { ...(parsed.stageRecords ?? {}) },
        dailyRecords: { ...(parsed.dailyRecords ?? {}) },
        achievements: { ...(parsed.achievements ?? {}) },
        stats: { ...def.stats, ...(parsed.stats ?? {}) },
        settings: { ...def.settings, ...(parsed.settings ?? {}) },
      };
      // Ensure all operators exist in map
      for (const op of OPERATOR_LIST) {
        if (!merged.operators[op.id]) {
          merged.operators[op.id] = {
            unlocked: op.unlockCost === 0,
            level: 1,
            exp: 0,
            elite: 0,
            selectedSkill: 1,
          };
        }
      }
      if (!merged.squad || merged.squad.length === 0) {
        merged.squad = [...def.squad];
      }
      return merged;
    } catch {
      return def;
    }
  }

  save(): void {
    const storage = this.getStorage();
    if (!storage) return;
    try {
      storage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota errors
    }
  }

  reset(): void {
    this.data = createDefaultSave();
    this.save();
  }

  exportJson(): string {
    return JSON.stringify(this.data, null, 2);
  }

  importJson(raw: string): boolean {
    try {
      const parsed = JSON.parse(raw) as SaveData;
      if (!parsed || typeof parsed.currency !== 'number' || !parsed.operators) {
        return false;
      }
      this.data = { ...createDefaultSave(), ...parsed };
      this.save();
      return true;
    } catch {
      return false;
    }
  }

  toggleSquadMember(opId: string): boolean {
    if (!this.data.operators[opId]?.unlocked) return false;
    const idx = this.data.squad.indexOf(opId);
    if (idx >= 0) {
      if (this.data.squad.length <= 1) return false; // Keep at least 1 operator
      this.data.squad.splice(idx, 1);
    } else {
      if (this.data.squad.length >= 8) return false;
      this.data.squad.push(opId);
    }
    this.save();
    return true;
  }

  unlockOperator(opId: string, cost: number): boolean {
    const prog = this.data.operators[opId];
    if (!prog || prog.unlocked || this.data.currency < cost) return false;
    this.data.currency -= cost;
    prog.unlocked = true;
    if (this.data.squad.length < 8 && !this.data.squad.includes(opId)) {
      this.data.squad.push(opId);
    }
    this.save();
    return true;
  }

  levelUpOperator(opId: string): { ok: boolean; cost: number } {
    const prog = this.data.operators[opId];
    if (!prog || !prog.unlocked) return { ok: false, cost: 0 };
    const maxLv = prog.elite >= 1 ? 30 : 15;
    if (prog.level >= maxLv) return { ok: false, cost: 0 };
    const cost = 40 + prog.level * 18;
    if (this.data.currency < cost) return { ok: false, cost };
    this.data.currency -= cost;
    prog.level += 1;
    this.save();
    return { ok: true, cost };
  }

  promoteOperator(opId: string): { ok: boolean; cost: number } {
    const prog = this.data.operators[opId];
    if (!prog || !prog.unlocked || prog.elite >= 1 || prog.level < 10) {
      return { ok: false, cost: 350 };
    }
    const cost = 350;
    if (this.data.currency < cost) return { ok: false, cost };
    this.data.currency -= cost;
    prog.elite = 1;
    prog.selectedSkill = 2; // Auto-equip newly unlocked Skill 2
    this.save();
    return { ok: true, cost };
  }

  setOperatorSkill(opId: string, skillIndex: 1 | 2): void {
    const prog = this.data.operators[opId];
    if (!prog) return;
    if (skillIndex === 2 && prog.elite < 1) return;
    prog.selectedSkill = skillIndex;
    this.save();
  }

  unlockScale(scale: ScaleType, cost = 180): boolean {
    if (this.data.unlockedScales.includes(scale) || this.data.currency < cost) return false;
    this.data.currency -= cost;
    this.data.unlockedScales.push(scale);
    this.save();
    return true;
  }

  recordEnemyDiscovered(enemyId: string): void {
    if (!this.data.discoveredEnemies.includes(enemyId)) {
      this.data.discoveredEnemies.push(enemyId);
      this.save();
    }
  }

  recordRelicDiscovered(relicId: string): void {
    if (!this.data.discoveredRelics.includes(relicId)) {
      this.data.discoveredRelics.push(relicId);
      this.save();
    }
  }

  applyBattleResult(result: BattleResult, squadIds: string[]): void {
    this.data.currency += result.currencyEarned;
    this.data.stats.totalKills += result.kills;
    this.data.stats.totalPerfectSkills += result.perfectSkills;

    // Grant EXP to deployed squad operators
    for (const id of squadIds) {
      const prog = this.data.operators[id];
      if (!prog || !prog.unlocked) continue;
      prog.exp += result.expEarned;
      const maxLv = prog.elite >= 1 ? 30 : 15;
      while (prog.level < maxLv && prog.exp >= prog.level * 120) {
        prog.exp -= prog.level * 120;
        prog.level += 1;
      }
    }

    if (result.victory) {
      this.data.stats.totalStagesCleared += 1;
      this.data.stats.highestRiskCleared = Math.max(
        this.data.stats.highestRiskCleared,
        result.riskLevel,
      );

      if (!result.stageId.startsWith('rogue_') && result.stageId !== 'endless' && !result.stageId.startsWith('daily_')) {
        const prev = this.data.stageRecords[result.stageId];
        if (!prev) {
          this.data.stageRecords[result.stageId] = {
            stars: result.stars,
            bestGrade: result.rhythmGrade,
            highestRisk: result.riskLevel,
            bestDifficulty: result.difficulty,
          };
        } else {
          prev.stars = Math.max(prev.stars, result.stars) as 0 | 1 | 2 | 3;
          if (GRADE_RANK[result.rhythmGrade] > GRADE_RANK[prev.bestGrade]) {
            prev.bestGrade = result.rhythmGrade;
          }
          prev.highestRisk = Math.max(prev.highestRisk, result.riskLevel);
          if (DIFF_RANK[result.difficulty] > DIFF_RANK[prev.bestDifficulty]) {
            prev.bestDifficulty = result.difficulty;
          }
        }
      }
    }

    this.save();
  }

  getTotalStars(): number {
    return Object.values(this.data.stageRecords).reduce((sum, r) => sum + r.stars, 0);
  }
}
