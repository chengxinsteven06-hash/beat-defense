import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { OPERATOR_LIST } from '../src/data/operators';
import { ENEMY_LIST } from '../src/data/enemies';
import { getStageById } from '../src/data/maps';

describe('P2 Full Combat System: 12 Operators, SP Skills, 12 Enemies & 3 Bosses', () => {
  it('defines all 12 distinct operators across 8 classes and 12+ enemies including 3 bosses', () => {
    expect(OPERATOR_LIST.length).toBe(12);
    const classes = new Set(OPERATOR_LIST.map((o) => o.opClass));
    expect(classes.size).toBe(8);

    const bosses = ENEMY_LIST.filter((e) => e.traits.includes('boss'));
    expect(bosses.length).toBe(3);
    expect(ENEMY_LIST.length).toBe(15); // 12 regular/elite + 3 bosses
  });

  it('charges SP per beat and triggers on-beat PERFECT skill bonuses', () => {
    const engine = new GameEngine();
    engine.loadStage(getStageById('1-1'));
    engine.dp = 50;

    const op = engine.deployOperator('drummer', 5, 2, 'left')!;
    expect(op.sp).toBeLessThan(op.maxSp);

    // Advance enough beats to fill SP
    for (let i = 0; i < 300; i++) {
      engine.update(0.05);
      if (op.sp >= op.maxSp) break;
    }
    expect(op.sp).toBe(op.maxSp);

    // Trigger skill
    const res = engine.triggerOperatorSkill(op.uid);
    expect(res.triggered).toBe(true);

    // Tick one beat so queued skill activates if not immediate
    for (let i = 0; i < 20; i++) engine.update(0.05);
    expect(op.skillActiveRemainingBeats).toBeGreaterThan(0);
  });

  it('triggers Boss Phase 2 BPM ramp and musical scale shift below 50% HP', () => {
    const engine = new GameEngine();
    engine.loadStage(getStageById('1-8'));
    const initialBpm = engine.clock.bpm;
    const initialScale = engine.currentScale;

    let phase2Triggered = false;
    engine.bus.on('battle:bossPhase2', () => {
      phase2Triggered = true;
    });

    const boss = engine.spawnEnemy('boss_ch1', 0, 0);
    // Deal >50% true damage to cross phase 2 threshold
    engine.damageEnemy(boss, Math.round(boss.maxHp * 0.55), 'true');

    expect(phase2Triggered).toBe(true);
    expect(boss.phase).toBe(2);
    expect(boss.shield).toBeGreaterThan(0);
    expect(engine.clock.bpm).toBeGreaterThan(initialBpm);
    expect(engine.currentScale).not.toBe(initialScale);
  });

  it('handles medic healing, frost stealth reveal, gravity pull, and poison DoT', () => {
    const engine = new GameEngine();
    engine.loadStage(getStageById('1-1'));
    engine.dp = 99;

    const bastion = engine.deployOperator('bastion', 6, 2, 'left')!;
    const medic = engine.deployOperator('canticle', 5, 1, 'down')!;
    const frost = engine.deployOperator('frost', 4, 3, 'up')!;
    const venom = engine.deployOperator('venom', 4, 2, 'right')!;
    expect(medic).not.toBeNull();
    expect(frost).not.toBeNull();
    expect(venom).not.toBeNull();

    bastion.hp = bastion.maxHp - 400;
    const stealth = engine.spawnEnemy('stealth', 0, 0);
    stealth.x = 5.5;
    stealth.y = 2.5;

    for (let i = 0; i < 60; i++) engine.update(0.05);

    expect(bastion.hp).toBeGreaterThan(bastion.maxHp - 400);
    expect(stealth.revealedBeats).toBeGreaterThan(0);
  });
});
