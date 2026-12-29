import type {
  BattleState,
  EnemyInstance,
  ScaleType,
  StageDef,
} from '../types/game';
import { BeatClock } from '../core/beatClock';
import { EventBus } from '../core/eventBus';
import { GridMap } from './grid';
import { getEnemyDef } from '../data/enemies';

interface ScheduledSpawn {
  enemyId: string;
  spawnBeat: number;
  spawnIndex: number;
  goalIndex: number;
  spawned: boolean;
}

export class GameEngine {
  readonly bus: EventBus;
  readonly clock: BeatClock;
  map!: GridMap;
  stage!: StageDef;

  state: BattleState = 'idle';
  dp = 0;
  maxDp = 99;
  lives = 3;
  maxLives = 3;
  currentScale: ScaleType = 'major';
  rootNote = 'C';

  enemies: EnemyInstance[] = [];
  kills = 0;
  leaks = 0;
  totalEnemies = 0;

  private spawnQueue: ScheduledSpawn[] = [];
  private uidCounter = 1;

  constructor(bus = new EventBus()) {
    this.bus = bus;
    this.clock = new BeatClock(110);
  }

  loadStage(stage: StageDef): void {
    this.stage = stage;
    this.map = new GridMap(stage.layout);
    this.clock.reset(stage.bpm);
    this.currentScale = stage.scale;
    this.rootNote = stage.rootNote;
    this.dp = stage.initialDp;
    this.lives = stage.maxLives;
    this.maxLives = stage.maxLives;
    this.enemies = [];
    this.kills = 0;
    this.leaks = 0;

    // Expand wave spawn definitions into concrete beat-scheduled spawns
    this.spawnQueue = [];
    for (const entry of stage.spawns) {
      for (let i = 0; i < entry.count; i++) {
        this.spawnQueue.push({
          enemyId: entry.enemyId,
          spawnBeat: entry.startBeat + i * entry.intervalBeats + (entry.offBeat ? 0.5 : 0),
          spawnIndex: entry.spawnIndex,
          goalIndex: entry.goalIndex ?? 0,
          spawned: false,
        });
      }
    }
    this.spawnQueue.sort((a, b) => a.spawnBeat - b.spawnBeat);
    this.totalEnemies = this.spawnQueue.length;

    this.state = 'playing';
    this.bus.emit('battle:stateChanged', { state: this.state });
    this.bus.emit('beat:bpmChanged', {
      bpm: this.clock.bpm,
      scale: this.currentScale,
      rootNote: this.rootNote,
    });
  }

  setPaused(paused: boolean): void {
    if (this.state !== 'playing' && this.state !== 'paused') return;
    this.clock.paused = paused;
    this.state = paused ? 'paused' : 'playing';
    this.bus.emit('battle:stateChanged', { state: this.state });
  }

  setSpeed(speed: number): void {
    this.clock.speedMultiplier = speed;
  }

  update(dtSeconds: number): void {
    if (this.state !== 'playing') return;

    const { scaledBeats, ticks } = this.clock.update(dtSeconds);

    // Process 16th-note step ticks
    for (const tick of ticks) {
      if (tick.isQuarter) {
        // Arknights × Rhythm: +1 DP per beat
        this.dp = Math.min(this.maxDp, this.dp + 1);
      }

      this.processSpawns(tick.totalSteps / 4);
      this.bus.emit('beat:step', tick);
    }

    // Continuous smooth enemy movement along grid path
    if (scaledBeats > 0) {
      this.updateEnemies(scaledBeats);
    }

    this.checkBattleEnd();
  }

  private processSpawns(currentBeatFloat: number): void {
    for (const item of this.spawnQueue) {
      if (item.spawned) continue;
      if (item.spawnBeat <= currentBeatFloat + 0.001) {
        item.spawned = true;
        this.spawnEnemy(item.enemyId, item.spawnIndex, item.goalIndex);
      } else {
        break;
      }
    }
  }

  spawnEnemy(enemyId: string, spawnIndex = 0, goalIndex = 0): EnemyInstance {
    const def = getEnemyDef(enemyId);
    const flying = def.traits.includes('flying');
    const path = this.map.getPath(spawnIndex, goalIndex, flying);
    const start = path[0] ?? { col: 0, row: 0 };

    const enemy: EnemyInstance = {
      uid: `e_${this.uidCounter++}`,
      defId: def.id,
      x: start.col + 0.5,
      y: start.row + 0.5,
      hp: def.maxHp,
      maxHp: def.maxHp,
      shield: 0,
      atk: def.atk,
      def: def.def,
      res: def.res,
      baseSpeed: def.speed,
      path,
      pathIndex: 1,
      blockedByOperatorUid: null,
      slowBeats: 0,
      slowFactor: 1,
      freezeBeats: 0,
      poisonBeats: 0,
      poisonDps: 0,
      revealedBeats: 0,
      hasteBuffed: false,
      phase: 1,
      hitFlash: 0,
      stepCounter: 0,
      dead: false,
      leaked: false,
      spawnProgress: 0,
    };

    this.enemies.push(enemy);
    this.bus.emit('enemy:spawned', { enemy });
    return enemy;
  }

  private updateEnemies(deltaBeats: number): void {
    for (const enemy of this.enemies) {
      if (enemy.dead || enemy.leaked) continue;

      if (enemy.spawnProgress < 1) {
        enemy.spawnProgress = Math.min(1, enemy.spawnProgress + deltaBeats * 2.5);
      }
      if (enemy.hitFlash > 0) {
        enemy.hitFlash = Math.max(0, enemy.hitFlash - deltaBeats * 4);
      }

      if (enemy.freezeBeats > 0) {
        enemy.freezeBeats = Math.max(0, enemy.freezeBeats - deltaBeats);
        continue;
      }

      if (enemy.blockedByOperatorUid) continue;

      let speed = enemy.baseSpeed;
      if (enemy.slowBeats > 0) {
        enemy.slowBeats = Math.max(0, enemy.slowBeats - deltaBeats);
        speed *= enemy.slowFactor;
      }
      if (enemy.hasteBuffed) {
        speed *= 1.35;
      }

      let remainingDist = speed * deltaBeats;

      while (remainingDist > 0 && enemy.pathIndex < enemy.path.length) {
        const target = enemy.path[enemy.pathIndex];
        const tx = target.col + 0.5;
        const ty = target.row + 0.5;
        const dx = tx - enemy.x;
        const dy = ty - enemy.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= remainingDist || dist < 0.0001) {
          enemy.x = tx;
          enemy.y = ty;
          remainingDist -= dist;
          enemy.pathIndex += 1;
        } else {
          enemy.x += (dx / dist) * remainingDist;
          enemy.y += (dy / dist) * remainingDist;
          remainingDist = 0;
        }
      }

      if (enemy.pathIndex >= enemy.path.length) {
        // Reached defense objective
        const def = getEnemyDef(enemy.defId);
        enemy.leaked = true;
        this.leaks += 1;
        this.lives = Math.max(0, this.lives - def.lifeCost);
        this.bus.emit('enemy:leaked', { enemy, livesRemaining: this.lives });
      }
    }

    // Remove finished enemies
    this.enemies = this.enemies.filter((e) => !e.dead && !e.leaked);
  }

  private checkBattleEnd(): void {
    if (this.lives <= 0) {
      this.state = 'defeat';
      this.bus.emit('battle:stateChanged', { state: 'defeat' });
      return;
    }

    const allSpawned = this.spawnQueue.every((s) => s.spawned);
    if (allSpawned && this.enemies.length === 0) {
      this.state = 'victory';
      this.bus.emit('battle:stateChanged', { state: 'victory' });
    }
  }
}
