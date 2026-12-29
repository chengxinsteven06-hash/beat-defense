import type {
  BattleResult,
  BattleState,
  ContractTag,
  DamageType,
  DifficultyId,
  Direction,
  EnemyInstance,
  GridPos,
  OperatorInstance,
  OperatorProgress,
  RelicDef,
  ScaleType,
  SequencerRecordEvent,
  SkillDef,
  StageDef,
} from '../types/game';
import { BeatClock } from '../core/beatClock';
import { EventBus } from '../core/eventBus';
import { getScaleNote } from '../core/scales';
import { GridMap } from './grid';
import { getEnemyDef } from '../data/enemies';
import { getOperatorDef, STARTER_OPERATOR_IDS } from '../data/operators';

interface ScheduledSpawn {
  enemyId: string;
  spawnBeat: number;
  spawnIndex: number;
  goalIndex: number;
  spawned: boolean;
}

export interface BattleModifiers {
  difficulty?: DifficultyId;
  enemyHpMult?: number;
  enemyAtkMult?: number;
  enemyCountMult?: number;
  bpmOffset?: number;
  bpmMult?: number;
  dpRegenMult?: number;
  initialDpOffset?: number;
  deployLimitDelta?: number;
  maxLivesCap?: number;
  offBeatSpawns?: boolean;
  extraStealth?: boolean;
  bossEnrage?: boolean;
  contracts?: ContractTag[];
  relics?: RelicDef[];
  operatorProgress?: Record<string, OperatorProgress>;
  autoSkillDefault?: boolean;
  rewardMult?: number;
}

export class GameEngine {
  readonly bus: EventBus;
  readonly clock: BeatClock;
  map!: GridMap;
  stage!: StageDef;

  state: BattleState = 'idle';
  dp = 0;
  private dpAccumulator = 0;
  maxDp = 99;
  lives = 3;
  maxLives = 3;
  deployLimit = 6;
  currentScale: ScaleType = 'major';
  rootNote = 'C';

  squadIds: string[] = [...STARTER_OPERATOR_IDS];
  operators: OperatorInstance[] = [];
  redeployCooldowns = new Map<string, number>();

  enemies: EnemyInstance[] = [];
  kills = 0;
  leaks = 0;
  totalEnemies = 0;

  // Rhythm metrics
  perfectSkills = 0;
  totalSkills = 0;
  rhythmCombo = 0;
  maxCombo = 0;
  recordedPattern: SequencerRecordEvent[] = [];

  // Endless mode tracking
  endlessWave = 0;
  endlessScore = 0;
  private nextEndlessSpawnBeat = 8;

  modifiers: BattleModifiers = {};

  private spawnQueue: ScheduledSpawn[] = [];
  private uidCounter = 1;
  private battleResultEmitted = false;

  constructor(bus = new EventBus()) {
    this.bus = bus;
    this.clock = new BeatClock(110);
  }

  private computeRelicAggregates() {
    const relics = this.modifiers.relics ?? [];
    let bpmDelta = 0;
    let initialDpDelta = 0;
    let globalAtkMult = 1;
    let globalHpMult = 1;
    let spRateMult = 1;
    let skillDurationMult = 1;
    let vanguardBlockDelta = 0;
    let extraLives = 0;
    let redeployMult = 1;
    let perfectBonusDelta = 0;
    let dpOnKillAll = 0;
    let slowStrengthBonus = 0;
    let poisonBonus = 0;
    const classAtkMult: Record<string, number> = {};

    for (const r of relics) {
      const ef = r.effect;
      if (ef.bpmDelta) bpmDelta += ef.bpmDelta;
      if (ef.initialDpDelta) initialDpDelta += ef.initialDpDelta;
      if (ef.globalAtkMult) globalAtkMult *= ef.globalAtkMult;
      if (ef.globalHpMult) globalHpMult *= ef.globalHpMult;
      if (ef.spRateMult) spRateMult *= ef.spRateMult;
      if (ef.skillDurationMult) skillDurationMult *= ef.skillDurationMult;
      if (ef.vanguardBlockDelta) vanguardBlockDelta += ef.vanguardBlockDelta;
      if (ef.extraLives) extraLives += ef.extraLives;
      if (ef.redeployMult) redeployMult *= ef.redeployMult;
      if (ef.perfectBonusDelta) perfectBonusDelta += ef.perfectBonusDelta;
      if (ef.dpOnKillAll) dpOnKillAll += ef.dpOnKillAll;
      if (ef.slowStrengthBonus) slowStrengthBonus += ef.slowStrengthBonus;
      if (ef.poisonBonus) poisonBonus += ef.poisonBonus;
      if (ef.classAtkMult) {
        for (const [cls, mult] of Object.entries(ef.classAtkMult)) {
          classAtkMult[cls] = (classAtkMult[cls] ?? 1) * (mult ?? 1);
        }
      }
    }

    return {
      bpmDelta,
      initialDpDelta,
      globalAtkMult,
      globalHpMult,
      spRateMult,
      skillDurationMult,
      vanguardBlockDelta,
      extraLives,
      redeployMult,
      perfectBonusDelta,
      dpOnKillAll,
      slowStrengthBonus,
      poisonBonus,
      classAtkMult,
    };
  }

  getRiskLevel(): number {
    return (this.modifiers.contracts ?? []).reduce((sum, c) => sum + c.risk, 0);
  }

  loadStage(stage: StageDef, squadIds?: string[], modifiers: BattleModifiers = {}): void {
    this.stage = stage;
    this.modifiers = modifiers;
    this.map = new GridMap(stage.layout);

    const relicAgg = this.computeRelicAggregates();
    const contracts = modifiers.contracts ?? [];

    let bpmMult = modifiers.bpmMult ?? 1;
    let dpRegenMult = modifiers.dpRegenMult ?? 1;
    let deployLimitDelta = modifiers.deployLimitDelta ?? 0;
    let maxLivesCap = modifiers.maxLivesCap;
    let offBeatSpawns = Boolean(modifiers.offBeatSpawns);

    for (const c of contracts) {
      if (c.bpmMult) bpmMult *= c.bpmMult;
      if (c.dpRegenMult) dpRegenMult *= c.dpRegenMult;
      if (c.deployLimitDelta) deployLimitDelta += c.deployLimitDelta;
      if (c.maxLivesCap !== undefined) {
        maxLivesCap = maxLivesCap === undefined ? c.maxLivesCap : Math.min(maxLivesCap, c.maxLivesCap);
      }
      if (c.offBeatSpawns) offBeatSpawns = true;
    }

    this.modifiers = {
      ...modifiers,
      dpRegenMult,
      offBeatSpawns,
    };

    const effectiveBpm = Math.round(
      Math.max(70, Math.min(220, (stage.bpm + (modifiers.bpmOffset ?? 0) + relicAgg.bpmDelta) * bpmMult)),
    );

    this.clock.reset(effectiveBpm);
    this.currentScale = stage.scale;
    this.rootNote = stage.rootNote;
    this.dp = Math.max(4, stage.initialDp + (modifiers.initialDpOffset ?? 0) + relicAgg.initialDpDelta);
    this.dpAccumulator = 0;

    const rawLives = stage.maxLives + relicAgg.extraLives;
    this.maxLives = maxLivesCap !== undefined ? Math.min(rawLives, maxLivesCap) : rawLives;
    this.lives = this.maxLives;
    this.deployLimit = Math.max(3, stage.deployLimit + deployLimitDelta);

    if (squadIds && squadIds.length > 0) {
      this.squadIds = [...squadIds];
    }

    this.operators = [];
    this.redeployCooldowns.clear();
    this.enemies = [];
    this.kills = 0;
    this.leaks = 0;
    this.perfectSkills = 0;
    this.totalSkills = 0;
    this.rhythmCombo = 0;
    this.maxCombo = 0;
    this.recordedPattern = [];
    this.battleResultEmitted = false;
    this.endlessWave = 0;
    this.endlessScore = 0;
    this.nextEndlessSpawnBeat = 4;

    const countMult = modifiers.enemyCountMult ?? 1;
    this.spawnQueue = [];
    for (const entry of stage.spawns) {
      const scaledCount = Math.max(1, Math.round(entry.count * countMult));
      for (let i = 0; i < scaledCount; i++) {
        this.spawnQueue.push({
          enemyId: entry.enemyId,
          spawnBeat:
            entry.startBeat +
            i * entry.intervalBeats +
            (entry.offBeat || offBeatSpawns ? 0.5 : 0),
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

  getActiveSkill(op: OperatorInstance): SkillDef {
    const def = getOperatorDef(op.defId);
    return op.activeSkillIndex === 2 && op.elite >= 1 ? def.skill2 : def.skill1;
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
        reason:
          def.placement === 'melee'
            ? '近战只能部署在地面'
            : def.placement === 'ranged'
              ? '远程只能部署在高台'
              : '该地块不可部署',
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
    const prog = this.modifiers.operatorProgress?.[defId];
    const level = prog?.level ?? 1;
    const elite = prog?.elite ?? 0;
    const selectedSkill: 1 | 2 = elite >= 1 && prog?.selectedSkill === 2 ? 2 : 1;

    const relicAgg = this.computeRelicAggregates();
    const levelScale = 1 + (level - 1) * 0.04 + elite * 0.16;
    const classAtk = relicAgg.classAtkMult[def.opClass] ?? 1;

    const maxHp = Math.round(def.maxHp * levelScale * relicAgg.globalHpMult);
    const atk = Math.round(def.atk * levelScale * relicAgg.globalAtkMult * classAtk);
    const defStat = Math.round(def.def * (1 + (level - 1) * 0.03 + elite * 0.12));
    const blockCount =
      def.blockCount + (def.opClass === 'vanguard' ? relicAgg.vanguardBlockDelta : 0);

    const skill = selectedSkill === 2 ? def.skill2 : def.skill1;

    this.dp -= def.cost;

    const op: OperatorInstance = {
      uid: `op_${this.uidCounter++}`,
      defId: def.id,
      col,
      row,
      facing,
      hp: maxHp,
      maxHp,
      atk,
      def: defStat,
      res: def.res + elite * 5,
      blockCount,
      blockedEnemyIds: [],
      sp: skill.initialSp,
      maxSp: skill.spCost,
      activeSkillIndex: selectedSkill,
      skillActiveRemainingBeats: 0,
      skillQueued: false,
      skillPerfectBonus: false,
      autoSkill: this.modifiers.autoSkillDefault ?? false,
      shield: 0,
      stepOffset: def.defaultStepOffset,
      lastFiredStep: -1,
      lastFiredTime: 0,
      rampTargetId: null,
      rampStacks: 0,
      level,
      elite,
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
    const relicAgg = this.computeRelicAggregates();

    this.releaseBlockedEnemies(op);
    this.operators.splice(idx, 1);

    const refund = Math.ceil(def.cost * 0.5);
    this.dp = Math.min(this.maxDp, this.dp + refund);
    this.redeployCooldowns.set(def.id, Math.max(6, Math.round(def.redeployBeats * relicAgg.redeployMult)));
    this.bus.emit('operator:retreated', { operator: op, refundedDp: refund });
    return true;
  }

  setOperatorStepOffset(uid: string, offset: number): void {
    const op = this.operators.find((o) => o.uid === uid);
    if (!op) return;
    op.stepOffset = ((offset % 16) + 16) % 16;
  }

  toggleOperatorAutoSkill(uid: string): boolean {
    const op = this.operators.find((o) => o.uid === uid);
    if (!op) return false;
    op.autoSkill = !op.autoSkill;
    return op.autoSkill;
  }

  /** Manual skill trigger with on-beat PERFECT timing evaluation */
  triggerOperatorSkill(uid: string): { triggered: boolean; isPerfect: boolean } {
    const op = this.operators.find((o) => o.uid === uid);
    if (!op || op.sp < op.maxSp || op.skillActiveRemainingBeats > 0 || op.skillQueued) {
      return { triggered: false, isPerfect: false };
    }

    const isPerfect = this.clock.isOnBeatWindow(0.24);
    this.totalSkills += 1;
    if (isPerfect) {
      this.perfectSkills += 1;
      this.rhythmCombo += 1;
      this.maxCombo = Math.max(this.maxCombo, this.rhythmCombo);
    } else {
      this.rhythmCombo = 0;
    }

    op.skillPerfectBonus = isPerfect;
    // Activate cleanly on the next beat (or immediately if already on beat)
    if (this.clock.getDistanceToBeat() <= 0.14) {
      this.activateOperatorSkill(op);
    } else {
      op.skillQueued = true;
    }

    return { triggered: true, isPerfect };
  }

  private activateOperatorSkill(op: OperatorInstance): void {
    const def = getOperatorDef(op.defId);
    const skill = this.getActiveSkill(op);
    const relicAgg = this.computeRelicAggregates();
    const isPerfect = op.skillPerfectBonus;
    const perfMult = isPerfect ? 1.2 + relicAgg.perfectBonusDelta : 1.0;

    op.sp = 0;
    op.skillQueued = false;
    op.skillActiveRemainingBeats = Math.round(skill.durationBeats * relicAgg.skillDurationMult);

    if (skill.dpGain) {
      const gained = Math.round(skill.dpGain * perfMult);
      this.dp = Math.min(this.maxDp, this.dp + gained);
      this.bus.emit('vfx:floatingText', {
        x: op.col + 0.5,
        y: op.row,
        text: `+${gained} DP`,
        color: '#fbbf24',
        scale: 1.15,
      });
    }

    if (skill.shieldAmount) {
      const sh = Math.round(skill.shieldAmount * perfMult);
      op.shield += sh;
      this.bus.emit('vfx:floatingText', {
        x: op.col + 0.5,
        y: op.row,
        text: `+${sh} 护盾`,
        color: '#60a5fa',
      });
    }

    // Immediate freeze burst for Frost S1
    if (skill.freezeBeats && def.opClass === 'supporter') {
      const targets = this.findTargetsForOperator(op);
      for (const e of targets) {
        e.freezeBeats = Math.max(e.freezeBeats, skill.freezeBeats * perfMult);
        e.revealedBeats = Math.max(e.revealedBeats, 8);
      }
      this.bus.emit('vfx:projectile', {
        fromX: op.col + 0.5,
        fromY: op.row + 0.5,
        toX: op.col + 0.5,
        toY: op.row + 0.5,
        color: '#06b6d4',
        kind: 'ice',
        radius: skill.aoeRadius ?? 2,
      });
    }

    if (isPerfect) {
      this.bus.emit('vfx:floatingText', {
        x: op.col + 0.5,
        y: op.row - 0.3,
        text: `★ PERFECT! +20%`,
        color: '#3ee8ff',
        scale: 1.2,
      });
    } else {
      this.bus.emit('vfx:floatingText', {
        x: op.col + 0.5,
        y: op.row - 0.3,
        text: `✦ ${skill.name}`,
        color: def.accentColor,
        scale: 1.05,
      });
    }

    this.bus.emit('vfx:shake', { intensity: isPerfect ? 3.5 : 2, durationMs: 140 });
    this.bus.emit('operator:skillTriggered', {
      operator: op,
      skillName: skill.name,
      isPerfect,
    });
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

    if (scaledBeats > 0) {
      for (const [id, cd] of this.redeployCooldowns.entries()) {
        const next = cd - scaledBeats;
        if (next <= 0) this.redeployCooldowns.delete(id);
        else this.redeployCooldowns.set(id, next);
      }
    }

    for (const tick of ticks) {
      if (tick.isQuarter) {
        this.onQuarterBeat(tick.isDownbeat, tick.beat);
      }

      if (this.stage.isEndless) {
        this.processEndlessDirector(tick.totalSteps / 4);
      }

      this.processSpawns(tick.totalSteps / 4);
      this.updateBlocking();
      this.processEnemyAurasAndSkills(tick.totalSteps);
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

  private onQuarterBeat(isDownbeat: boolean, currentBeat: number): void {
    const dpRegen = this.modifiers.dpRegenMult ?? 1;
    this.dpAccumulator += dpRegen;
    if (this.dpAccumulator >= 1) {
      const whole = Math.floor(this.dpAccumulator);
      this.dpAccumulator -= whole;
      this.dp = Math.min(this.maxDp, this.dp + whole);
    }

    const relicAgg = this.computeRelicAggregates();

    // Update operator SP, active skill durations, queued skills, stealth reveal
    for (const op of this.operators) {
      const def = getOperatorDef(op.defId);

      // Passive stealth reveal for Frost & Venom
      if (def.traits.includes('reveal_stealth')) {
        const tileSet = new Set(this.getOperatorAttackTiles(op).map((t) => `${t.col},${t.row}`));
        for (const e of this.enemies) {
          if (e.dead || e.leaked) continue;
          if (tileSet.has(`${Math.floor(e.x)},${Math.floor(e.y)}`)) {
            e.revealedBeats = Math.max(e.revealedBeats, 2);
          }
        }
      }

      if (op.skillActiveRemainingBeats > 0) {
        op.skillActiveRemainingBeats = Math.max(0, op.skillActiveRemainingBeats - 1);
        if (op.skillActiveRemainingBeats === 0) {
          op.skillPerfectBonus = false;
        }
      } else {
        op.sp = Math.min(op.maxSp, op.sp + relicAgg.spRateMult);
        if (op.skillQueued) {
          this.activateOperatorSkill(op);
        } else if (op.autoSkill && op.sp >= op.maxSp && isDownbeat) {
          this.totalSkills += 1;
          op.skillPerfectBonus = false;
          this.activateOperatorSkill(op);
        }
      }
    }

    // Tick poison DoT & reveal decay on enemies
    for (const enemy of this.enemies) {
      if (enemy.dead || enemy.leaked) continue;
      if (enemy.revealedBeats > 0) {
        enemy.revealedBeats = Math.max(0, enemy.revealedBeats - 1);
      }
      if (enemy.poisonBeats > 0) {
        enemy.poisonBeats = Math.max(0, enemy.poisonBeats - 1);
        this.damageEnemy(enemy, Math.round(enemy.poisonDps), 'arts');
      }
    }

    void currentBeat;
  }

  private processEndlessDirector(currentBeatFloat: number): void {
    if (currentBeatFloat < this.nextEndlessSpawnBeat) return;

    this.endlessWave += 1;
    const wave = this.endlessWave;

    // Ramp BPM + shift scale every 5 waves!
    const scales: ScaleType[] = ['major', 'dorian', 'minor', 'pentatonic', 'phrygian'];
    const targetBpm = Math.min(185, 108 + wave * 3);
    const targetScale = scales[Math.floor((wave - 1) / 3) % scales.length];
    if (targetBpm !== this.clock.bpm || targetScale !== this.currentScale) {
      this.clock.bpm = targetBpm;
      this.currentScale = targetScale;
      this.bus.emit('beat:bpmChanged', {
        bpm: this.clock.bpm,
        scale: this.currentScale,
        rootNote: this.rootNote,
      });
    }

    const pool = ['grunt', 'runner', 'heavy', 'drone', 'stealth', 'bomber', 'resistor', 'herald', 'mender', 'summoner'];
    const unlockedCount = Math.min(pool.length, 3 + Math.floor(wave * 0.9));
    const count = 4 + Math.floor(wave * 1.4);
    const numSpawns = Math.max(1, this.map.spawns.length);

    for (let i = 0; i < count; i++) {
      const enemyId = pool[(wave * 3 + i * 5) % unlockedCount];
      this.spawnQueue.push({
        enemyId,
        spawnBeat: currentBeatFloat + i * Math.max(1.5, 4 - wave * 0.12),
        spawnIndex: i % numSpawns,
        goalIndex: 0,
        spawned: false,
      });
    }

    if (wave % 5 === 0) {
      const bossIds = ['boss_ch1', 'boss_ch2', 'boss_ch3'];
      const bossId = bossIds[(Math.floor(wave / 5) - 1) % bossIds.length];
      this.spawnQueue.push({
        enemyId: bossId,
        spawnBeat: currentBeatFloat + 4,
        spawnIndex: 0,
        goalIndex: 0,
        spawned: false,
      });
      this.bus.emit('ui:toast', { text: `无尽第 ${wave} 波 — BOSS 降临！BPM ${targetBpm}`, tone: 'boss' });
    } else if (wave % 3 === 0) {
      this.spawnQueue.push({
        enemyId: 'elite_knight',
        spawnBeat: currentBeatFloat + 6,
        spawnIndex: wave % numSpawns,
        goalIndex: 0,
        spawned: false,
      });
    }

    this.spawnQueue.sort((a, b) => a.spawnBeat - b.spawnBeat);
    this.totalEnemies = this.spawnQueue.length;
    this.nextEndlessSpawnBeat = currentBeatFloat + 28 + Math.min(14, count);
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

  spawnEnemy(enemyId: string, spawnIndex = 0, goalIndex = 0, customPos?: { x: number; y: number; path: GridPos[]; pathIndex: number }): EnemyInstance {
    const def = getEnemyDef(enemyId);
    const contracts = this.modifiers.contracts ?? [];
    let hpMult = this.modifiers.enemyHpMult ?? 1;
    let atkMult = this.modifiers.enemyAtkMult ?? 1;
    let bossEnrage = Boolean(this.modifiers.bossEnrage);

    for (const c of contracts) {
      if (c.enemyHpMult) hpMult *= c.enemyHpMult;
      if (c.enemyAtkMult) atkMult *= c.enemyAtkMult;
      if (c.bossEnrage) bossEnrage = true;
    }

    if (this.stage.isEndless && this.endlessWave > 1) {
      hpMult *= 1 + (this.endlessWave - 1) * 0.12;
      atkMult *= 1 + (this.endlessWave - 1) * 0.06;
    }

    if (bossEnrage && def.traits.includes('boss')) {
      hpMult *= 1.35;
      atkMult *= 1.25;
    }

    const flying = def.traits.includes('flying');
    const path = customPos?.path ?? this.map.getPath(spawnIndex, goalIndex, flying);
    const start = path[0] ?? { col: 0, row: 0 };

    const maxHp = Math.round(def.maxHp * hpMult);
    const enemy: EnemyInstance = {
      uid: `e_${this.uidCounter++}`,
      defId: def.id,
      x: customPos ? customPos.x : start.col + 0.5,
      y: customPos ? customPos.y : start.row + 0.5,
      hp: maxHp,
      maxHp,
      shield: 0,
      atk: Math.round(def.atk * atkMult),
      def: def.def,
      res: def.res,
      baseSpeed: def.speed,
      path,
      pathIndex: customPos ? customPos.pathIndex : 1,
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

  private processEnemyAurasAndSkills(totalSteps: number): void {
    // Reset haste aura flags
    for (const e of this.enemies) {
      e.hasteBuffed = false;
    }

    const heralds = this.enemies.filter(
      (e) => !e.dead && !e.leaked && getEnemyDef(e.defId).traits.includes('aura_haste'),
    );
    for (const h of heralds) {
      for (const e of this.enemies) {
        if (e.dead || e.leaked || e.uid === h.uid) continue;
        if (Math.hypot(e.x - h.x, e.y - h.y) <= 2.4) {
          e.hasteBuffed = true;
        }
      }
    }

    // Healer enemies heal every 16 steps (4 beats)
    if (totalSteps > 0 && totalSteps % 16 === 0) {
      for (const e of this.enemies) {
        if (e.dead || e.leaked) continue;
        const def = getEnemyDef(e.defId);
        if (!def.traits.includes('healer')) continue;
        const healAmt = def.traits.includes('boss') ? 220 : 95;
        let healed: EnemyInstance | null = null;
        for (const ally of this.enemies) {
          if (ally.dead || ally.leaked || ally.hp >= ally.maxHp) continue;
          if (Math.hypot(ally.x - e.x, ally.y - e.y) <= 2.5) {
            if (!healed || ally.hp / ally.maxHp < healed.hp / healed.maxHp) {
              healed = ally;
            }
          }
        }
        if (healed) {
          healed.hp = Math.min(healed.maxHp, healed.hp + healAmt);
          this.bus.emit('vfx:floatingText', {
            x: healed.x,
            y: healed.y - 0.35,
            text: `+${healAmt}`,
            color: '#4ade80',
          });
        }
      }
    }

    // Summoner enemies spawn 2 mini_beat every 40 steps (10 beats)
    if (totalSteps > 0 && totalSteps % 40 === 0) {
      const summoners = this.enemies.filter(
        (e) => !e.dead && !e.leaked && getEnemyDef(e.defId).traits.includes('summoner'),
      );
      for (const s of summoners) {
        for (let k = 0; k < 2; k++) {
          this.spawnEnemy('mini_beat', 0, 0, {
            x: s.x + (k === 0 ? -0.15 : 0.15),
            y: s.y,
            path: s.path,
            pathIndex: s.pathIndex,
          });
          this.totalEnemies += 1;
        }
      }
    }
  }

  private updateBlocking(): void {
    for (const op of this.operators) {
      op.blockedEnemyIds = op.blockedEnemyIds.filter((eid) => {
        const e = this.enemies.find((en) => en.uid === eid && !en.dead && !en.leaked);
        return Boolean(e && e.blockedByOperatorUid === op.uid);
      });
    }

    for (const enemy of this.enemies) {
      if (enemy.dead || enemy.leaked || enemy.blockedByOperatorUid) continue;
      const eDef = getEnemyDef(enemy.defId);
      if (eDef.traits.includes('flying')) continue;

      for (const op of this.operators) {
        const oDef = getOperatorDef(op.defId);
        if (oDef.placement === 'ranged') continue;
        if (op.blockedEnemyIds.length >= op.blockCount) continue;

        const dist = Math.hypot(enemy.x - (op.col + 0.5), enemy.y - (op.row + 0.5));
        if (dist <= 0.48) {
          enemy.blockedByOperatorUid = op.uid;
          op.blockedEnemyIds.push(enemy.uid);
          break;
        }
      }
    }
  }

  private processOperatorStep(step: number, bar: number): void {
    const relicAgg = this.computeRelicAggregates();

    for (const op of this.operators) {
      const def = getOperatorDef(op.defId);
      const skill = this.getActiveSkill(op);
      const skillOn = op.skillActiveRemainingBeats > 0;
      const perfMult = skillOn && op.skillPerfectBonus ? 1.2 + relicAgg.perfectBonusDelta : 1.0;

      const intervalMult = skillOn && skill.intervalMultiplier ? skill.intervalMultiplier : 1;
      const interval = Math.max(1, Math.round(def.attackStepInterval * intervalMult));

      if (((step - op.stepOffset) % interval + interval) % interval !== 0) {
        continue;
      }

      const note = getScaleNote(
        this.rootNote,
        this.currentScale,
        def.noteDegree + (step % 3 === 0 ? 0 : 1),
        def.octave,
        bar,
      );

      // MEDIC branch
      if (def.damageType === 'heal') {
        const allies = this.findHealTargets(op);
        if (allies.length === 0) continue;

        const maxTargets = 1 + (skillOn && skill.extraTargets ? skill.extraTargets : 0);
        const picked = allies.slice(0, maxTargets);
        const healMult = (skillOn && skill.healMultiplier ? skill.healMultiplier : 1) * perfMult;
        const healAmt = Math.round(op.atk * healMult);

        op.lastFiredStep = step;
        op.lastFiredTime = this.clock.elapsedSeconds;

        for (const ally of picked) {
          const actual = Math.min(ally.maxHp - ally.hp, healAmt);
          ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
          op.totalHeal += actual;
          if (skillOn && skill.shieldAmount) {
            ally.shield += Math.round(skill.shieldAmount * perfMult);
          }
          if (skillOn && skill.id === 'tempo_blessing') {
            ally.sp = Math.min(ally.maxSp, ally.sp + 2);
          }
          this.bus.emit('vfx:projectile', {
            fromX: op.col + 0.5,
            fromY: op.row + 0.5,
            toX: ally.col + 0.5,
            toY: ally.row + 0.5,
            color: def.color,
            kind: 'heal',
          });
          this.bus.emit('vfx:floatingText', {
            x: ally.col + 0.5,
            y: ally.row + 0.1,
            text: `+${healAmt}`,
            color: '#34d399',
          });
          this.bus.emit('operator:healed', { operator: op, target: ally, amount: healAmt, note });
        }

        this.recordNote(bar, step, def.id, def.soundProfile, note, skillOn);
        this.bus.emit('operator:fired', {
          operator: op,
          targets: [],
          note,
          isSkill: skillOn,
          vfxType: 'heal',
        });
        continue;
      }

      // OFFENSIVE OPERATORS
      const targets = this.findTargetsForOperator(op);
      if (targets.length === 0) {
        op.rampTargetId = null;
        op.rampStacks = 0;
        continue;
      }

      const atkMult = (skillOn && skill.atkMultiplier ? skill.atkMultiplier : 1) * perfMult;
      const hits = skillOn && skill.hits ? skill.hits : 1;
      const baseAtk = op.atk * atkMult;

      op.lastFiredStep = step;
      op.lastFiredTime = this.clock.elapsedSeconds;
      this.recordNote(bar, step, def.id, def.soundProfile, note, skillOn);

      if (def.traits.includes('chain_lightning')) {
        const maxChain = 3 + (skillOn && skill.extraTargets ? skill.extraTargets : 0);
        const primary = targets[0];
        const chain: EnemyInstance[] = [primary];
        const visited = new Set<string>([primary.uid]);
        let anchor = primary;
        for (let jump = 1; jump < maxChain; jump++) {
          let nearest: EnemyInstance | null = null;
          let bestDist = 2.7;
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

        this.bus.emit('vfx:projectile', {
          fromX: op.col + 0.5,
          fromY: op.row + 0.5,
          toX: primary.x,
          toY: primary.y,
          color: def.color,
          kind: 'lightning',
          extraPoints: chain.map((c) => ({ x: c.x, y: c.y })),
        });

        chain.forEach((enemy, idx) => {
          const falloff = Math.max(0.55, 1 - idx * 0.14);
          this.damageEnemy(enemy, Math.round(baseAtk * falloff), 'arts', op);
          if (skillOn && skill.id === 'thunder_arpeggio') {
            enemy.slowBeats = Math.max(enemy.slowBeats, 2);
            enemy.slowFactor = Math.min(enemy.slowFactor, 0.65);
          }
        });

        this.bus.emit('operator:fired', { operator: op, targets: chain, note, isSkill: skillOn, vfxType: 'lightning' });
      } else if (def.traits.includes('beam_ramp')) {
        const beamCount = 1 + (skillOn && skill.extraTargets ? skill.extraTargets : 0);
        const picked = targets.slice(0, beamCount);
        const primary = picked[0];

        if (skillOn && skill.id === 'harmonic_hyperbeam') {
          op.rampStacks = 6;
          op.rampTargetId = primary.uid;
        } else if (op.rampTargetId === primary.uid) {
          op.rampStacks = Math.min(6, op.rampStacks + 1);
        } else {
          op.rampTargetId = primary.uid;
          op.rampStacks = 1;
        }

        const rampMult = 1 + op.rampStacks * 0.25;
        const dmgType: DamageType = skillOn && skill.id === 'harmonic_hyperbeam' ? 'true' : 'arts';

        for (const t of picked) {
          this.bus.emit('vfx:projectile', {
            fromX: op.col + 0.5,
            fromY: op.row + 0.5,
            toX: t.x,
            toY: t.y,
            color: skillOn ? '#f472b6' : def.color,
            kind: 'laser',
          });
          this.damageEnemy(t, Math.round(baseAtk * rampMult), dmgType, op);
        }

        this.bus.emit('operator:fired', { operator: op, targets: picked, note, isSkill: skillOn, vfxType: 'laser' });
      } else if (def.traits.includes('aoe_splash')) {
        const primary = targets[0];
        const radius = skillOn && skill.aoeRadius ? skill.aoeRadius : 1.3;

        for (let h = 0; h < hits; h++) {
          const hitList = this.enemies.filter(
            (e) => !e.dead && !e.leaked && Math.hypot(e.x - primary.x, e.y - primary.y) <= radius,
          );
          for (const e of hitList) {
            this.damageEnemy(e, Math.round(baseAtk), def.damageType, op);
          }
          this.bus.emit('vfx:projectile', {
            fromX: op.col + 0.5,
            fromY: op.row + 0.5,
            toX: primary.x,
            toY: primary.y,
            color: def.color,
            kind: 'mortar',
            radius,
          });
        }
        this.bus.emit('vfx:shake', { intensity: 2, durationMs: 90 });
        this.bus.emit('operator:fired', { operator: op, targets: [primary], note, isSkill: skillOn, vfxType: 'mortar' });
      } else if (def.traits.includes('aoe_slam') || (skillOn && skill.aoeRadius && def.placement === 'melee')) {
        const radius = skillOn && skill.aoeRadius ? skill.aoeRadius : 1.35;
        const cx = op.col + 0.5;
        const cy = op.row + 0.5;
        const hitList = targets.filter((e) => Math.hypot(e.x - cx, e.y - cy) <= radius + 0.45);
        const finalTargets = hitList.length > 0 ? hitList : [targets[0]];

        for (const e of finalTargets) {
          this.damageEnemy(e, Math.round(baseAtk), def.damageType, op);
          if (skillOn && skill.freezeBeats) {
            e.freezeBeats = Math.max(e.freezeBeats, skill.freezeBeats);
          }
        }
        if (skillOn && skill.id === 'resonance_bulwark') {
          op.hp = Math.min(op.maxHp, op.hp + 95);
        }

        this.bus.emit('vfx:projectile', {
          fromX: cx,
          fromY: cy,
          toX: targets[0].x,
          toY: targets[0].y,
          color: def.color,
          kind: 'slam',
          radius,
        });
        this.bus.emit('operator:fired', { operator: op, targets: finalTargets, note, isSkill: skillOn, vfxType: 'slam' });
      } else if (def.traits.includes('gravity_pull')) {
        const pullAmt = (skillOn && skill.pullStrength ? skill.pullStrength : 0.45) * perfMult;
        const hitTargets = targets.slice(0, skillOn ? 8 : 4);
        const cx = hitTargets[0].x;
        const cy = hitTargets[0].y;

        for (const e of hitTargets) {
          this.damageEnemy(e, Math.round(baseAtk), 'arts', op);
          this.pullEnemyBack(e, pullAmt);
          if (skillOn && skill.id === 'event_horizon') {
            e.slowBeats = Math.max(e.slowBeats, 4);
            e.slowFactor = Math.min(e.slowFactor, 0.45);
          }
        }

        this.bus.emit('vfx:projectile', {
          fromX: op.col + 0.5,
          fromY: op.row + 0.5,
          toX: cx,
          toY: cy,
          color: def.color,
          kind: 'gravity',
          radius: skillOn && skill.aoeRadius ? skill.aoeRadius : 1.5,
        });
        this.bus.emit('operator:fired', { operator: op, targets: hitTargets, note, isSkill: skillOn, vfxType: 'gravity' });
      } else if (def.traits.includes('poison')) {
        const poisonBonus = 1 + relicAgg.poisonBonus;
        const hitTargets = targets.slice(0, skillOn ? 8 : 4);
        for (const e of hitTargets) {
          this.damageEnemy(e, Math.round(baseAtk * 0.65), 'arts', op);
          e.poisonBeats = Math.max(e.poisonBeats, skillOn ? 7 : 5);
          e.poisonDps = Math.max(e.poisonDps, Math.round(baseAtk * 0.55 * poisonBonus));
          e.revealedBeats = Math.max(e.revealedBeats, 5);
          if (skillOn && skill.id === 'acid_bassline') {
            e.slowBeats = Math.max(e.slowBeats, 3);
            e.slowFactor = Math.min(e.slowFactor, 0.6);
          }
        }
        this.bus.emit('vfx:projectile', {
          fromX: op.col + 0.5,
          fromY: op.row + 0.5,
          toX: hitTargets[0].x,
          toY: hitTargets[0].y,
          color: def.color,
          kind: 'poison',
          radius: skillOn && skill.aoeRadius ? skill.aoeRadius : 1.4,
        });
        this.bus.emit('operator:fired', { operator: op, targets: hitTargets, note, isSkill: skillOn, vfxType: 'poison' });
      } else if (def.traits.includes('slow')) {
        const maxT = 1 + (skillOn && skill.extraTargets ? skill.extraTargets : 0);
        const picked = skillOn && skill.aoeRadius ? targets : targets.slice(0, maxT);
        const slowFactor = Math.max(0.25, (skillOn ? 0.4 : 0.55) - relicAgg.slowStrengthBonus);

        for (const e of picked) {
          this.damageEnemy(e, Math.round(baseAtk), 'arts', op);
          e.slowBeats = Math.max(e.slowBeats, 4);
          e.slowFactor = Math.min(e.slowFactor, slowFactor);
          e.revealedBeats = Math.max(e.revealedBeats, 5);
          if (skillOn && skill.freezeBeats) {
            e.freezeBeats = Math.max(e.freezeBeats, 0.9);
          }
          this.bus.emit('vfx:projectile', {
            fromX: op.col + 0.5,
            fromY: op.row + 0.5,
            toX: e.x,
            toY: e.y,
            color: def.color,
            kind: 'ice',
          });
        }
        this.bus.emit('operator:fired', { operator: op, targets: picked, note, isSkill: skillOn, vfxType: 'ice' });
      } else {
        // Standard single-target (Snare Vanguard, Blade Guard, Hawkeye Sniper, Bastion Defender)
        const target = targets[0];
        const kind =
          def.opClass === 'sniper'
            ? 'arrow'
            : def.opClass === 'defender'
              ? 'slam'
              : 'slash';

        const isFlying = getEnemyDef(target.defId).traits.includes('flying');
        const airBonus =
          def.traits.includes('anti_air') && isFlying
            ? skillOn && skill.id === 'harmonic_snipe'
              ? 1.65
              : 1.25
            : 1;

        for (let h = 0; h < hits; h++) {
          if (target.dead) break;
          this.damageEnemy(target, Math.round(baseAtk * airBonus), def.damageType, op);
        }

        this.bus.emit('vfx:projectile', {
          fromX: op.col + 0.5,
          fromY: op.row + 0.5,
          toX: target.x,
          toY: target.y,
          color: def.color,
          kind,
        });
        this.bus.emit('operator:fired', { operator: op, targets: [target], note, isSkill: skillOn, vfxType: kind });
      }
    }
  }

  private pullEnemyBack(enemy: EnemyInstance, tilesBack: number): void {
    const def = getEnemyDef(enemy.defId);
    // Bosses resist 70% of pull
    const effective = def.traits.includes('boss') ? tilesBack * 0.3 : tilesBack;
    if (enemy.blockedByOperatorUid) return;

    let rem = effective;
    while (rem > 0 && enemy.pathIndex > 1) {
      const prev = enemy.path[enemy.pathIndex - 1];
      const px = prev.col + 0.5;
      const py = prev.row + 0.5;
      const dx = px - enemy.x;
      const dy = py - enemy.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= rem) {
        enemy.x = px;
        enemy.y = py;
        rem -= dist;
        enemy.pathIndex = Math.max(1, enemy.pathIndex - 1);
      } else {
        enemy.x += (dx / dist) * rem;
        enemy.y += (dy / dist) * rem;
        rem = 0;
      }
    }
  }

  private recordNote(
    bar: number,
    step: number,
    operatorId: string,
    soundProfile: string,
    note: string,
    isSkill: boolean,
  ): void {
    if (this.recordedPattern.length < 2400) {
      this.recordedPattern.push({ bar, step, operatorId, soundProfile, note, isSkill });
    }
  }

  private findHealTargets(op: OperatorInstance): OperatorInstance[] {
    const tiles = this.getOperatorAttackTiles(op);
    const tileSet = new Set(tiles.map((t) => `${t.col},${t.row}`));

    const injured = this.operators.filter(
      (ally) => ally.hp < ally.maxHp && tileSet.has(`${ally.col},${ally.row}`),
    );
    injured.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    return injured;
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

    inRange.sort((a, b) => {
      if (def.traits.includes('anti_air')) {
        const af = getEnemyDef(a.defId).traits.includes('flying') ? 1 : 0;
        const bf = getEnemyDef(b.defId).traits.includes('flying') ? 1 : 0;
        if (af !== bf) return bf - af;
      }
      const ab = a.blockedByOperatorUid === op.uid ? 1 : 0;
      const bb = b.blockedByOperatorUid === op.uid ? 1 : 0;
      if (ab !== bb) return bb - ab;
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
      color: damageType === 'true' ? '#3ee8ff' : damageType === 'arts' ? '#c084fc' : '#fef08a',
    });

    // Check Boss Phase 2 transition!
    const eDef = getEnemyDef(enemy.defId);
    if (
      enemy.hp > 0 &&
      enemy.phase === 1 &&
      eDef.bossPhase2 &&
      enemy.hp / enemy.maxHp <= eDef.bossPhase2.hpThreshold
    ) {
      this.triggerBossPhase2(enemy);
    }

    if (enemy.hp <= 0) {
      enemy.dead = true;
      this.kills += 1;
      if (this.stage.isEndless) {
        this.endlessScore += eDef.scoreValue;
      }

      if (enemy.blockedByOperatorUid) {
        const blocker = this.operators.find((o) => o.uid === enemy.blockedByOperatorUid);
        if (blocker) {
          blocker.blockedEnemyIds = blocker.blockedEnemyIds.filter((id) => id !== enemy.uid);
        }
        enemy.blockedByOperatorUid = null;
      }

      // Explosive bomber deals AoE damage to nearby operators on death
      const isExplosive = eDef.traits.includes('explosive');
      if (isExplosive) {
        this.handleBomberExplosion(enemy);
      }

      const relicAgg = this.computeRelicAggregates();
      let dpBonus = relicAgg.dpOnKillAll;
      if (sourceOp && getOperatorDef(sourceOp.defId).traits.includes('dp_on_kill')) {
        dpBonus += 2;
      }
      if (dpBonus > 0) {
        this.dp = Math.min(this.maxDp, this.dp + dpBonus);
        this.bus.emit('vfx:floatingText', {
          x: sourceOp ? sourceOp.col + 0.5 : enemy.x,
          y: sourceOp ? sourceOp.row + 0.1 : enemy.y - 0.4,
          text: `+${dpBonus} DP`,
          color: '#fbbf24',
        });
      }

      this.bus.emit('enemy:died', { enemy, killerId: sourceOp?.uid, explosion: isExplosive });
    }

    return finalDmg;
  }

  private triggerBossPhase2(boss: EnemyInstance): void {
    const def = getEnemyDef(boss.defId);
    const p2 = def.bossPhase2;
    if (!p2) return;

    boss.phase = 2;
    boss.shield += p2.shieldOnTrigger;
    boss.atk = Math.round(boss.atk * p2.atkMultiplier);
    boss.baseSpeed *= p2.speedMultiplier;

    this.clock.bpm = p2.newBpm;
    this.currentScale = p2.newScale;

    this.bus.emit('vfx:shake', { intensity: 6, durationMs: 420 });
    this.bus.emit('beat:bpmChanged', {
      bpm: this.clock.bpm,
      scale: this.currentScale,
      rootNote: this.rootNote,
    });
    this.bus.emit('battle:bossPhase2', {
      enemy: boss,
      announcement: p2.announcement,
      newBpm: p2.newBpm,
      newScale: p2.newScale,
    });
    this.bus.emit('ui:toast', { text: p2.announcement, tone: 'boss' });
  }

  private handleBomberExplosion(enemy: EnemyInstance): void {
    const deadOps: OperatorInstance[] = [];
    for (const op of this.operators) {
      const dist = Math.hypot(op.col + 0.5 - enemy.x, op.row + 0.5 - enemy.y);
      if (dist <= 1.45) {
        let dmg = Math.max(40, 240 - op.def);
        if (op.shield > 0) {
          const abs = Math.min(op.shield, dmg);
          op.shield -= abs;
          dmg -= abs;
        }
        op.hp -= dmg;
        this.bus.emit('vfx:floatingText', {
          x: op.col + 0.5,
          y: op.row + 0.1,
          text: `BOOM -${dmg}`,
          color: '#f97316',
        });
        if (op.hp <= 0) deadOps.push(op);
      }
    }
    this.bus.emit('vfx:projectile', {
      fromX: enemy.x,
      fromY: enemy.y,
      toX: enemy.x,
      toY: enemy.y,
      color: '#f97316',
      kind: 'mortar',
      radius: 1.45,
    });
    this.bus.emit('vfx:shake', { intensity: 4, durationMs: 220 });
    this.removeDeadOperators(deadOps);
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

    this.removeDeadOperators(deadOps);
  }

  private removeDeadOperators(deadOps: OperatorInstance[]): void {
    if (deadOps.length === 0) return;
    const relicAgg = this.computeRelicAggregates();
    for (const op of deadOps) {
      const def = getOperatorDef(op.defId);
      this.releaseBlockedEnemies(op);
      this.operators = this.operators.filter((o) => o.uid !== op.uid);
      this.redeployCooldowns.set(
        def.id,
        Math.max(6, Math.round(def.redeployBeats * relicAgg.redeployMult)),
      );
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
      } else {
        enemy.slowFactor = 1;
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

  private buildResult(victory: boolean): BattleResult {
    const stars: 0 | 1 | 2 | 3 = !victory
      ? 0
      : this.leaks === 0
        ? 3
        : this.leaks <= 2
          ? 2
          : 1;

    const perfectRatio = this.totalSkills > 0 ? this.perfectSkills / this.totalSkills : 0.75;
    const rhythmGrade: 'S' | 'A' | 'B' | 'C' =
      !victory
        ? 'C'
        : perfectRatio >= 0.75 && this.leaks === 0
          ? 'S'
          : perfectRatio >= 0.45
            ? 'A'
            : perfectRatio >= 0.2
              ? 'B'
              : 'C';

    const risk = this.getRiskLevel();
    const rewardMult = (this.modifiers.rewardMult ?? 1) * (1 + risk * 0.12);
    const currencyEarned = victory
      ? Math.round(this.stage.rewardCurrency * (0.5 + stars * 0.2) * rewardMult)
      : Math.round(this.stage.rewardCurrency * 0.25);

    const expEarned = victory ? Math.round(60 + this.kills * 3 + risk * 15) : Math.round(this.kills * 1.5);

    return {
      stageId: this.stage.id,
      victory,
      stars,
      rhythmGrade,
      leaks: this.leaks,
      kills: this.kills,
      totalEnemies: this.totalEnemies,
      perfectSkills: this.perfectSkills,
      totalSkills: this.totalSkills,
      maxCombo: this.maxCombo,
      riskLevel: risk,
      difficulty: this.modifiers.difficulty ?? 'normal',
      currencyEarned,
      expEarned,
      durationBeats: this.clock.currentBeat,
      recordedPattern: [...this.recordedPattern],
    };
  }

  private checkBattleEnd(): void {
    if (this.battleResultEmitted) return;

    if (this.lives <= 0) {
      this.state = 'defeat';
      this.battleResultEmitted = true;
      this.bus.emit('battle:stateChanged', { state: 'defeat' });
      this.bus.emit('battle:ended', { result: this.buildResult(false) });
      return;
    }

    if (this.stage.isEndless) return;

    const allSpawned = this.spawnQueue.every((s) => s.spawned);
    if (allSpawned && this.enemies.length === 0) {
      this.state = 'victory';
      this.battleResultEmitted = true;
      this.bus.emit('battle:stateChanged', { state: 'victory' });
      this.bus.emit('battle:ended', { result: this.buildResult(true) });
    }
  }
}
