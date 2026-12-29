import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, evaluateAchievements } from '../src/data/achievements';
import { createDefaultSave, SaveManager } from '../src/game/saveManager';
import { OPERATOR_LIST } from '../src/data/operators';
import { ENEMY_LIST } from '../src/data/enemies';

describe('P5 Polish: Achievements, Save Import/Export & Full Progression', () => {
  it('defines 20 achievements and unlocks rewards automatically when criteria are met', () => {
    expect(ACHIEVEMENTS.length).toBe(20);
    const save = createDefaultSave();
    const initialCurrency = save.currency;

    save.stats.totalStagesCleared = 1;
    save.stats.totalPerfectSkills = 1;
    save.stageRecords['1-8'] = { stars: 3, bestGrade: 'S', highestRisk: 5, bestDifficulty: 'hard' };
    save.stats.highestRiskCleared = 5;

    const unlocked = evaluateAchievements(save);
    expect(unlocked.length).toBeGreaterThanOrEqual(4);
    expect(save.currency).toBeGreaterThan(initialCurrency);

    // Re-evaluating does not double-grant rewards
    const secondPass = evaluateAchievements(save);
    expect(secondPass.length).toBe(0);
  });

  it('supports JSON save export and import roundtrip cleanly', () => {
    const sm1 = new SaveManager();
    sm1.data.currency = 9999;
    sm1.data.endlessBestWave = 14;
    const json = sm1.exportJson();

    const sm2 = new SaveManager();
    expect(sm2.importJson(json)).toBe(true);
    expect(sm2.data.currency).toBe(9999);
    expect(sm2.data.endlessBestWave).toBe(14);
    expect(sm2.importJson('not valid json')).toBe(false);
  });

  it('verifies complete catalog counts for Codex (12 operators, 15 enemies/bosses)', () => {
    expect(OPERATOR_LIST.length).toBe(12);
    expect(ENEMY_LIST.length).toBe(15);
    for (const op of OPERATOR_LIST) {
      expect(op.skill1.name.length).toBeGreaterThan(0);
      expect(op.skill2.name.length).toBeGreaterThan(0);
      expect(op.soundProfile.length).toBeGreaterThan(0);
    }
  });
});
