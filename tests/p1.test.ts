import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/game/engine';
import { getStageById } from '../src/data/maps';

describe('P1 Gameplay: Deployment, Blocking, Combat, Retreat & Full Stage Clear', () => {
  it('enforces ground vs high-ground placement rules and DP costs', () => {
    const engine = new GameEngine();
    engine.loadStage(getStageById('1-1'));

    // Tile (4,2) is ground '.', tile (1,1) is high '#'
    expect(engine.canDeploy('drummer', 4, 2).ok).toBe(true);
    expect(engine.canDeploy('drummer', 1, 1).ok).toBe(false); // melee cannot go on high
    expect(engine.canDeploy('hawkeye', 1, 1).ok).toBe(true);
    expect(engine.canDeploy('hawkeye', 4, 2).ok).toBe(false); // ranged cannot go on ground

    const dpBefore = engine.dp;
    const op = engine.deployOperator('drummer', 4, 2, 'left');
    expect(op).not.toBeNull();
    expect(engine.dp).toBe(dpBefore - 10);

    // Retreat refunds 50% DP and sets redeploy cooldown
    expect(engine.retreatOperator(op!.uid)).toBe(true);
    expect(engine.dp).toBe(dpBefore - 10 + 5);
    expect(engine.getRedeployCooldown('drummer')).toBeGreaterThan(0);
    expect(engine.canDeploy('drummer', 4, 2).ok).toBe(false);
  });

  it('can clear Stage 1-1 with 3 stars using starter operators and records musical pattern', () => {
    const engine = new GameEngine();
    engine.loadStage(getStageById('1-1'));
    engine.dp = 60; // Enough DP to test full formation right away

    // Deploy Vanguard on path, Defender behind, Sniper & Caster on high ground overlooking path
    expect(engine.deployOperator('drummer', 6, 2, 'left')).not.toBeNull();
    expect(engine.deployOperator('bastion', 8, 2, 'left')).not.toBeNull();
    expect(engine.deployOperator('hawkeye', 5, 1, 'down')).not.toBeNull();
    expect(engine.deployOperator('tesla', 7, 3, 'up')).not.toBeNull();

    // Run up to 120 seconds of battle
    for (let i = 0; i < 2400 && engine.state === 'playing'; i++) {
      engine.update(0.05);
    }

    expect(engine.state).toBe('victory');
    expect(engine.leaks).toBe(0);
    expect(engine.kills).toBe(engine.totalEnemies);
    expect(engine.recordedPattern.length).toBeGreaterThan(20);
  });
});
