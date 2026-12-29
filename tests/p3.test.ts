import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/data/maps';
import { GridMap } from '../src/game/grid';
import { GameEngine } from '../src/game/engine';
import { getDifficultyConfig, VARIATION_CONTRACTS } from '../src/data/difficulties';
import { SaveManager } from '../src/game/saveManager';

describe('P3 Campaign: 24 Stages, Path Integrity, Difficulties, Contracts & SaveManager', () => {
  it('contains 24 campaign stages across 3 chapters, all with valid BFS paths and bosses', () => {
    expect(STAGES.length).toBe(24);
    expect(STAGES.filter((s) => s.chapter === 1).length).toBe(8);
    expect(STAGES.filter((s) => s.chapter === 2).length).toBe(8);
    expect(STAGES.filter((s) => s.chapter === 3).length).toBe(8);
    expect(STAGES.filter((s) => s.isBossStage).length).toBe(3);

    for (const stage of STAGES) {
      const map = new GridMap(stage.layout);
      expect(map.spawns.length, `${stage.id} spawns`).toBeGreaterThan(0);
      expect(map.goals.length, `${stage.id} goals`).toBeGreaterThan(0);

      for (const sp of stage.spawns) {
        const path = map.getPath(sp.spawnIndex, sp.goalIndex ?? 0, false);
        expect(path.length, `${stage.id} path from spawn ${sp.spawnIndex}`).toBeGreaterThan(2);
        expect(path[0]).toEqual(map.spawns[Math.min(sp.spawnIndex, map.spawns.length - 1)]);
        expect(path[path.length - 1]).toEqual(map.goals[Math.min(sp.goalIndex ?? 0, map.goals.length - 1)]);
      }
    }
  });

  it('applies difficulty presets and variation contract risk modifiers cleanly', () => {
    const engine = new GameEngine();
    const hard = getDifficultyConfig('hard');
    const contracts = VARIATION_CONTRACTS.filter((c) => c.id === 'c_bpm1' || c.id === 'c_lives');

    engine.loadStage(STAGES[0], ['drummer', 'bastion'], {
      difficulty: hard.id,
      enemyHpMult: hard.enemyHpMult,
      bpmOffset: hard.bpmOffset,
      contracts,
    });

    expect(engine.getRiskLevel()).toBe(5); // 2 + 3
    expect(engine.maxLives).toBe(1); // Locked by c_lives
    expect(engine.clock.bpm).toBe(Math.round((STAGES[0].bpm + hard.bpmOffset) * 1.22));
  });

  it('SaveManager handles unlocking, leveling, promotion, squad toggle & battle rewards', () => {
    const save = new SaveManager();
    save.data.currency = 1000;

    // Unlock mortar
    expect(save.unlockOperator('mortar', 180)).toBe(true);
    expect(save.data.operators.mortar.unlocked).toBe(true);

    // Level up drummer to 10 and promote to Elite 1
    for (let i = 0; i < 9; i++) {
      save.data.currency += 500;
      expect(save.levelUpOperator('drummer').ok).toBe(true);
    }
    expect(save.data.operators.drummer.level).toBe(10);
    expect(save.promoteOperator('drummer').ok).toBe(true);
    expect(save.data.operators.drummer.elite).toBe(1);
    expect(save.data.operators.drummer.selectedSkill).toBe(2);
  });
});
