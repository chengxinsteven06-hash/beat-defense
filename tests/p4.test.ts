import { describe, expect, it } from 'vitest';
import { RELICS } from '../src/data/relics';
import { RoguelikeManager } from '../src/game/roguelike';
import { getDailyChallenge } from '../src/game/dailyChallenge';
import { GameEngine } from '../src/game/engine';
import { ENDLESS_STAGE, STAGES } from '../src/data/maps';

describe('P4 Long-Term Modes: Integrated Strategies Roguelike, Relics, Endless & Daily Challenge', () => {
  it('defines 18 relics and applies their gameplay modifiers inside GameEngine', () => {
    expect(RELICS.length).toBeGreaterThanOrEqual(18);
    const engine = new GameEngine();
    const metro = RELICS.find((r) => r.id === 'metronome')!;
    const baton = RELICS.find((r) => r.id === 'golden_baton')!;
    const boots = RELICS.find((r) => r.id === 'tempo_boots')!;

    engine.loadStage(STAGES[0], ['drummer'], { relics: [metro, baton, boots] });
    expect(engine.clock.bpm).toBe(STAGES[0].bpm - 10);
    expect(engine.dp).toBe(STAGES[0].initialDp + 8);

    const op = engine.deployOperator('drummer', 4, 2, 'left')!;
    expect(op.blockCount).toBe(3); // base 2 + 1 from tempo_boots
  });

  it('runs a Roguelike Integrated Strategies floor progression with rewards, events & shop', () => {
    const rogue = new RoguelikeManager();
    const run = rogue.startNewRun('balanced', 42);
    expect(run.floor).toBe(1);
    expect(run.squad.length).toBe(4);
    expect(run.relicIds).toContain('golden_baton');

    const startNodes = rogue.getSelectableNodeIds();
    expect(startNodes.length).toBe(2);

    const entered = rogue.enterNode(startNodes[0]);
    expect(entered?.action).toBe('battle');

    const outcome = rogue.completeBattleNode(true, 0);
    expect(outcome.runCompleted).toBe(false);
    expect(rogue.run!.pendingRewards!.length).toBeGreaterThan(0);

    rogue.claimReward(0);
    expect(rogue.run!.pendingRewards).toBeNull();
    expect(rogue.getSelectableNodeIds().length).toBeGreaterThan(0);
  });

  it('generates deterministic Daily Challenge per date key', () => {
    const d1 = getDailyChallenge('2026-12-30');
    const d2 = getDailyChallenge('2026-12-30');
    const d3 = getDailyChallenge('2026-12-31');

    expect(d1.seed).toBe(d2.seed);
    expect(d1.stage.id).toBe(d2.stage.id);
    expect(d1.contracts.map((c) => c.id)).toEqual(d2.contracts.map((c) => c.id));
    expect(d1.contracts.length).toBe(3);
    expect(d1.seed).not.toBe(d3.seed);
  });

  it('Endless mode dynamically spawns waves and escalates BPM', () => {
    const engine = new GameEngine();
    engine.loadStage(ENDLESS_STAGE, ['drummer', 'bastion']);
    const startBpm = engine.clock.bpm;

    // Simulate ~40 seconds to trigger multiple endless waves
    for (let i = 0; i < 800; i++) {
      engine.update(0.05);
      engine.lives = 5; // Keep alive for test
    }

    expect(engine.endlessWave).toBeGreaterThanOrEqual(2);
    expect(engine.clock.bpm).toBeGreaterThan(startBpm);
  });
});
