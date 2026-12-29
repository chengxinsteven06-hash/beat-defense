import { describe, expect, it } from 'vitest';
import { BeatClock } from '../src/core/beatClock';
import { getScaleNote, getScaleChord } from '../src/core/scales';
import { GridMap } from '../src/game/grid';
import { GameEngine } from '../src/game/engine';
import { getStageById } from '../src/data/maps';

describe('P0 Core: BeatClock, Scales, Pathfinding & Engine', () => {
  it('BeatClock advances steps and beats deterministically at 120 BPM', () => {
    const clock = new BeatClock(120);
    // At 120 BPM, 1 beat = 0.5s, 1 16th-step = 0.125s
    let totalTicks = 0;
    let quarterTicks = 0;
    for (let i = 0; i < 20; i++) {
      const { ticks } = clock.update(0.05); // 20 * 0.05 = 1.0s = 2 beats = 8 steps
      totalTicks += ticks.length;
      quarterTicks += ticks.filter((t) => t.isQuarter).length;
    }
    expect(totalTicks).toBe(8);
    expect(quarterTicks).toBe(2);
    expect(clock.currentBeat).toBe(2);
  });

  it('Scales quantize notes and chords cleanly', () => {
    expect(getScaleNote('C', 'major', 0, 4, 0)).toBe('C4');
    expect(getScaleNote('C', 'major', 2, 4, 0)).toBe('E4');
    expect(getScaleNote('C', 'minor', 2, 4, 0)).toBe('D#4');
    expect(getScaleChord('C', 'major', 0, 3)).toEqual(['C3', 'E3', 'G3']);
  });

  it('GridMap finds valid shortest path from spawn to goal', () => {
    const stage = getStageById('1-1');
    const map = new GridMap(stage.layout);
    expect(map.spawns.length).toBeGreaterThan(0);
    expect(map.goals.length).toBeGreaterThan(0);
    const path = map.getPath(0, 0, false);
    expect(path.length).toBeGreaterThan(5);
    expect(path[0]).toEqual(map.spawns[0]);
    expect(path[path.length - 1]).toEqual(map.goals[0]);
  });

  it('GameEngine regenerates DP per beat and moves enemies to goal', () => {
    const engine = new GameEngine();
    const stage = getStageById('1-1');
    engine.loadStage(stage);
    const initialDp = engine.dp;

    // Simulate 10 seconds at 108 BPM (~18 beats)
    for (let i = 0; i < 200; i++) {
      engine.update(0.05);
    }

    expect(engine.dp).toBeGreaterThan(initialDp);
    expect(engine.enemies.length + engine.leaks).toBeGreaterThan(0);
  });
});
