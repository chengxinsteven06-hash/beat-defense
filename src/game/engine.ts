import type {
  BattleState,
  DamageType,
  Direction,
  EnemyInstance,
  GridPos,
  OperatorInstance,
  ScaleType,
  SequencerRecordEvent,
  StageDef,
} from '../types/game';
import { BeatClock } from '../core/beatClock';
import { EventBus } from '../core/eventBus';
import { getScaleNote } from '../core/scales';
import { GridMap } from './grid';
import { getEnemyDef } from '../data/enemies';
import { getOperatorDef } from '../data/operators';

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
  deployLimit = 6;
  currentScale: ScaleType = 'major';
  rootNote = 'C';

  squadIds: string[] = ['drummer', 'bastion', 'hawkeye', 'tesla'];
  operators: OperatorInstance[] = [];
  /** Map operator defId -> remaining redeploy cooldown in beats */
  redeployCooldowns = new Map<string, number>();

  enemies: EnemyInstance[] = [];
  kills = 0;
  leaks = 0;
  totalEnemies = 0;
  recordedPattern: SequencerRecordEvent[] = [];

  private spawnQueue: ScheduledSpawn[] = [];
  private uidCounter = 1;

  constructor(bus = new EventBus()) {
    this.bus = bus;
    this.clock = new BeatClock(110);
  }

  loadStage(stage: StageDef, squadIds?: string[]): void {
    this.stage = stage;
    this.map = new GridMap(stage.layout);
    this.clock.reset(stage.bpm);
    this.currentScale = stage.scale;
    this.rootNote = stage.rootNote;
    this.dp = stage.initialDp;
    this.lives = stage.maxLives;
    this.maxLives = stage.maxLives;
    this.deployLimit = stage.deployLimit;
    if (squadIds && squadIds.length > 0) {
      this.squadIds = [...squadIds];
    }

    this.operators = [];
    this.redeployCooldowns.clear();
    this.enemies = [];
    this.kills = 0;
    this.leaks = 0;
    this.recordedPattern = [];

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

  isOperatorDeployed(defId: string): boolean {
    return this.operators.some((op) => op.defId === defId);
  }

  getRedeployCooldown(defId: string): number {
    return this.redeployCooldowns.get(defId) ?? 0;
  }

  getOperatorAt(col: number, row: number): OperatorInstance | undefined {
    return this.operators.find((op) => op.col === col && op.row === row);
  }

  canDeploy(defId: string, col: number, row: number): { ok: boolean; reason?: string } {
    if (this.state !== 'playing' && this.state !== 'paused') {
      return { ok: false, reason: '战斗未开始' };
    }
    if (!this.map.isInBounds(col, row)) {
      return { ok: false, reason: '超出地图边界' };
    }
    const def = getOperatorDef(defId);
    if (this.isOperatorDeployed(defId)) {
      return { ok: false, reason: '干员已在场上' };
    }
    if (this.getRedeployCooldown(defId) > 0) {
      return { ok: false, reason: '再部署冷却中' };
    }
    if (this.operators.length >= this.deployLimit) {
      return { ok: false, reason: '已达部署上限' };
    }
    if (this.dp < def.cost) {
      return { ok: false, reason: 'DP 不足' };
    }
    if (!this.map.canPlace(col, row, def.placement)) {
      return {
        ok: false,
        reason: def.placement === 'melee' ? '近战只能部署在地面' : '远程只能部署在高台',
      };
    }
    if (this.getOperatorAt(col, row)) {
      return { ok: false, reason: '该地块已有干员' };
    }
    return { ok: true };
  }

  deployOperator(defId: string, col: number, row: number, facing: Direction): OperatorInstance | null {
    const check = this.canDeploy(defId, col, row);
    if (!check.ok) return null;

    const def = getOperatorDef(defId);
    this.dp -= def.cost;

    const op: OperatorInstance = {
      uid: `op_${this.uidCounter++}`,
      defId: def.id,
      col,
      row,
      facing,
      hp: def.maxHp,
      maxHp: def.maxHp,
      atk: def.atk,
      def: def.def,
      res: def.res,
      blockCount: def.blockCount,
      blockedEnemyIds: [],
      sp: def.skill1.initialSp,
      maxSp: def.skill1.spCost,
      activeSkillIndex: 1,
      skillActiveRemainingBeats: 0,
      skillQueued: false,
      skillPerfectBonus: false,
      autoSkill: false,
      shield: 0,
      stepOffset: def.defaultStepOffset,
      lastFiredStep: -1,
      lastFiredTime: 0,
      rampTargetId: null,
      rampStacks: 0,
      level: 1,
      elite: 0,
      totalDamage: 0,
      totalHeal: 0,
    };

    this.operators.push(op);
    this.bus.emit('operator:deployed', { operator: op });
    return op;
  }

  retreatOperator(uid: string): boolean {
    const idx = this.operators.findIndex((o) => o.uid === uid);
    if (idx === -1) return false;
    const op = this.operators[idx];
    const def = getOperatorDef(op.defId);

    this.releaseBlockedEnemies(op);
    this.operators.splice(idx, 1);

    const refund = Math.ceil(def.cost * 0.5);
    this.dp = Math.min(this.maxDp, this.dp + refund);
    this.redeployCooldowns.set(def.id, def.redeployBeats);
    this.bus.emit('operator:retreated', { operator: op, refundedDp: refund });
    return true;
  }

  setOperatorStepOffset(uid: string, offset: number): void {
    const op = this.operators.find((o) => o.uid === uid);
    if (!op) return;
    op.stepOffset = ((offset % 16) + 16) % 16;
  }

  getOperatorAttackTiles(op: OperatorInstance): GridPos[] {
    const def = getOperatorDef(op.defId);
    return GridMap.getAttackTiles(op.col, op.row, op.facing, def.range);
  }

  private releaseBlockedEnemies(op: OperatorInstance): void {
    for (const enemyId of op.blockedEnemyIds) {
      const e = this.enemies.find((en) => en.uid === enemyId);
      if (e && e.blockedByOperatorUid === op.uid) {
        e.blockedByOperatorUid = null;
      }
    }
    op.blockedEnemyIds = [];
  }

  update(dtSeconds: number): void {
    if (this.state !== 'playing') return;

    const { scaledBeats, ticks } = this.clock.update(dtSeconds);

    // Tick down redeploy cooldowns continuously in beats
    if (scaledBeats > 0) {
      for (const [id, cd] of this.redeployCooldowns.entries()) {
        const next = cd - scaledBeats;
        if (next <= 0) {
          this.redeployCooldowns.delete(id);
        } else {
          this.redeployCooldowns.set(id, next);
        }
      }
    }

    for (const tick of ticks) {
      if (tick.isQuarter) {
        this.dp = Math.min(this.maxDp, this.dp + 1);
      }

      this.processSpawns(tick.totalSteps / 4);
      this.updateBlocking();
      this.processOperatorStep(tick.step, tick.bar);
      this.processEnemyAttacks();
      this.bus.emit('beat:step', tick);
    }

    if (scaledBeats > 0) {
      this.updateEnemies(scaledBeats);
      this.updateBlocking();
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

  private updateBlocking(): void {
    // Clean up dead/missing blocked IDs
    for (const op of this.operators) {
      op.blockedEnemyIds = op.blockedEnemyIds.filter((eid) => {
        const e = this.enemies.find((en) => en.uid === eid && !en.dead && !en.leaked);
        return Boolean(e && e.blockedByOperatorUid === op.uid);
      });
    }

    // Assign unblocked ground enemies to melee operators sharing their tile
    for (const enemy of this.enemies) {
      if (enemy.dead || enemy.leaked || enemy.blockedByOperatorUid) continue;
      const eDef = getEnemyDef(enemy.defId);
      if (eDef.traits.includes('flying')) continue;

      for (const op of this.operators) {
        const oDef = getOperatorDef(op.defId);
        if (oDef.placement === 'ranged') continue;
        if (op.blockedEnemyIds.length >= op.blockCount) continue;

        const dist = Math.hypot(enemy.x - (op.col + 0.5), enemy.y - (op.row + 0.5));
        if (dist <= 0.45) {
          enemy.blockedByOperatorUid = op.uid;
          op.blockedEnemyIds.push(enemy.uid);
          break;
        }
      }
    }
  }

  private processOperatorStep(step: number, bar: number): void {
    for (const op of this.operators) {
      const def = getOperatorDef(op.defId);
      const interval = Math.max(1, def.attackStepInterval);
      if (((step - op.stepOffset) % interval + interval) % interval !== 0) {
        continue;
      }

      const targets = this.findTargetsForOperator(op);
      if (targets.length === 0) continue;

      const note = getScaleNote(
        this.rootNote,
        this.currentScale,
        def.noteDegree + (step % 3 === 0 ? 0 : 1),
        def.octave,
        bar,
      );

      op.lastFiredStep = step;
      op.lastFiredTime = this.clock.elapsedSeconds;

      // Record musical event
      this.recordedPattern.push({
        bar,
        step,
        operatorId: def.id,
        soundProfile: def.soundProfile,
        note,
        isSkill: op.skillActiveRemainingBeats > 0,
      });

      // Apply attack based on operator traits
      if (def.traits.includes('chain_lightning')) {
        const primary = targets[0];
        const chain: EnemyInstance[] = [primary];
        const visited = new Set<string>([primary.uid]);
        let anchor = primary;
        for (let jump = 0; jump < 2; jump++) {
          let nearest: EnemyInstance | null = null;
          let bestDist = 2.6;
          for (const candidate of this.enemies) {
            if (candidate.dead || candidate.leaked || visited.has(candidate.uid)) continue;
            const d = Math.hypot(candidate.x - anchor.x, candidate.y - anchor.y);
            if (d < bestDist) {
              bestDist = d;
              nearest = candidate;
            }
          }
          if (!nearest) break;
          chain.push(nearest);
          visited.add(nearest.uid);
          anchor = nearest;
        }

        const extraPoints = chain.map((c) => ({ x: c.x, y: c.y }));
        this.bus.emit('vfx:projectile', {
          fromX: op.col + 0.5,
          fromY: op.row + 0.5,
          toX: primary.x,
          toY: primary.y,
          color: def.color,
          kind: 'lightning',
          extraPoints,
        });

        chain.forEach((enemy, idx) => {
          const falloff = idx === 0 ? 1 : idx === 1 ? 0.78 : 0.62;
          this.damageEnemy(enemy, Math.round(op.atk * falloff), def.damageType, op);
        });

        this.bus.emit('operator:fired', {
          operator: op,
          targets: chain,
          note,
          isSkill: false,
          vfxType: 'lightning',
        });
      } else {
        const target = targets[0];
        const kind =
          def.opClass === 'sniper'
            ? 'arrow'
            : def.opClass === 'defender'
              ? 'slam'
              : 'slash';

        this.bus.emit('vfx:projectile', {
          fromX: op.col + 0.5,
          fromY: op.row + 0.5,
          toX: target.x,
          toY: target.y,
          color: def.color,
          kind,
        });

        this.damageEnemy(target, op.atk, def.damageType, op);

        this.bus.emit('operator:fired', {
          operator: op,
          targets: [target],
          note,
          isSkill: false,
          vfxType: kind,
        });
      }
    }
  }

  private findTargetsForOperator(op: OperatorInstance): EnemyInstance[] {
    const def = getOperatorDef(op.defId);
    const tiles = this.getOperatorAttackTiles(op);
    const tileSet = new Set(tiles.map((t) => `${t.col},${t.row}`));

    const inRange = this.enemies.filter((e) => {
      if (e.dead || e.leaked) return false;
      const eDef = getEnemyDef(e.defId);
      if (eDef.traits.includes('flying') && def.placement === 'melee') return false;
      if (eDef.traits.includes('stealth') && !e.blockedByOperatorUid && e.revealedBeats <= 0) {
        return false;
      }
      const ec = Math.floor(e.x);
      const er = Math.floor(e.y);
      return tileSet.has(`${ec},${er}`);
    });

    if (inRange.length === 0) return [];

    // Prioritize blocked enemies for melee, flying for anti_air, otherwise closest to goal
    inRange.sort((a, b) => {
      if (def.traits.includes('anti_air')) {
        const af = getEnemyDef(a.defId).traits.includes('flying') ? 1 : 0;
        const bf = getEnemyDef(b.defId).traits.includes('flying') ? 1 : 0;
        if (af !== bf) return bf - af;
      }
      const ab = a.blockedByOperatorUid === op.uid ? 1 : 0;
      const bb = b.blockedByOperatorUid === op.uid ? 1 : 0;
      if (ab !== bb) return bb - ab;
      // Further along path = closer to goal
      return b.pathIndex - a.pathIndex;
    });

    return inRange;
  }

  damageEnemy(
    enemy: EnemyInstance,
    rawAtk: number,
    damageType: DamageType,
    sourceOp?: OperatorInstance,
  ): number {
    if (enemy.dead || enemy.leaked) return 0;

    let finalDmg = rawAtk;
    if (damageType === 'physical') {
      finalDmg = Math.max(Math.round(rawAtk * 0.05), Math.round(rawAtk - enemy.def));
    } else if (damageType === 'arts') {
      finalDmg = Math.max(Math.round(rawAtk * 0.05), Math.round(rawAtk * (1 - enemy.res / 100)));
    }

    if (enemy.shield > 0) {
      const absorbed = Math.min(enemy.shield, finalDmg);
      enemy.shield -= absorbed;
      finalDmg -= absorbed;
    }

    enemy.hp -= finalDmg;
    enemy.hitFlash = 1;
    if (sourceOp) {
      sourceOp.totalDamage += finalDmg;
    }

    this.bus.emit('enemy:damaged', { enemy, amount: finalDmg, damageType });
    this.bus.emit('vfx:floatingText', {
      x: enemy.x,
      y: enemy.y - 0.35,
      text: `-${finalDmg}`,
      color: damageType === 'arts' ? '#c084fc' : '#fef08a',
    });

    if (enemy.hp <= 0) {
      enemy.dead = true;
      this.kills += 1;

      if (enemy.blockedByOperatorUid) {
        const blocker = this.operators.find((o) => o.uid === enemy.blockedByOperatorUid);
        if (blocker) {
          blocker.blockedEnemyIds = blocker.blockedEnemyIds.filter((id) => id !== enemy.uid);
        }
        enemy.blockedByOperatorUid = null;
      }

      if (sourceOp) {
        const opDef = getOperatorDef(sourceOp.defId);
        if (opDef.traits.includes('dp_on_kill')) {
          this.dp = Math.min(this.maxDp, this.dp + 2);
          this.bus.emit('vfx:floatingText', {
            x: sourceOp.col + 0.5,
            y: sourceOp.row + 0.1,
            text: '+2 DP',
            color: '#fbbf24',
          });
        }
      }

      this.bus.emit('enemy:died', { enemy, killerId: sourceOp?.uid });
    }

    return finalDmg;
  }

  private processEnemyAttacks(): void {
    const deadOps: OperatorInstance[] = [];

    for (const enemy of this.enemies) {
      if (enemy.dead || enemy.leaked || !enemy.blockedByOperatorUid) continue;
      const eDef = getEnemyDef(enemy.defId);
      enemy.stepCounter += 1;
      if (enemy.stepCounter < eDef.attackStepInterval) continue;
      enemy.stepCounter = 0;

      const blocker = this.operators.find((o) => o.uid === enemy.blockedByOperatorUid);
      if (!blocker) {
        enemy.blockedByOperatorUid = null;
        continue;
      }

      let dmg = Math.max(Math.round(enemy.atk * 0.08), Math.round(enemy.atk - blocker.def));
      if (blocker.shield > 0) {
        const absorbed = Math.min(blocker.shield, dmg);
        blocker.shield -= absorbed;
        dmg -= absorbed;
      }
      blocker.hp -= dmg;

      if (blocker.hp <= 0 && !deadOps.includes(blocker)) {
        deadOps.push(blocker);
      }
    }

    for (const op of deadOps) {
      const def = getOperatorDef(op.defId);
      this.releaseBlockedEnemies(op);
      this.operators = this.operators.filter((o) => o.uid !== op.uid);
      this.redeployCooldowns.set(def.id, def.redeployBeats);
      this.bus.emit('operator:died', { operator: op });
    }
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
        const def = getEnemyDef(enemy.defId);
        enemy.leaked = true;
        this.leaks += 1;
        this.lives = Math.max(0, this.lives - def.lifeCost);
        this.bus.emit('enemy:leaked', { enemy, livesRemaining: this.lives });
      }
    }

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
