export type Direction = 'up' | 'right' | 'down' | 'left';

export type TileType =
  | 'void'
  | 'ground'      // Walkable by ground enemies & deployable for melee operators
  | 'high'        // High ground: deployable for ranged operators
  | 'road'        // Walkable by enemies, NOT deployable
  | 'spawn'       // Enemy entry point (red box)
  | 'goal'        // Defense objective (blue box)
  | 'wall';       // Impassable, non-deployable obstacle

export type ScaleType = 'major' | 'minor' | 'dorian' | 'pentatonic' | 'phrygian';

export type OperatorClass =
  | 'vanguard'    // 先锋
  | 'guard'       // 近卫
  | 'defender'    // 重装
  | 'sniper'      // 狙击
  | 'caster'      // 术师
  | 'medic'       // 医疗
  | 'supporter'   // 辅助
  | 'specialist'; // 特种

export type PlacementType = 'melee' | 'ranged' | 'both';

export type DamageType = 'physical' | 'arts' | 'true' | 'heal';

/** Subdivision of a 4/4 bar (16 steps = 1 bar of 16th notes, 4 steps = 1 quarter beat) */
export type BeatSubdivision = 1 | 2 | 4 | 8 | 16;

export interface GridPos {
  col: number;
  row: number;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface RangeOffset {
  /** Forward distance along facing direction */
  dx: number;
  /** Lateral offset perpendicular to facing direction */
  dy: number;
}

export interface SkillDef {
  id: string;
  name: string;
  description: string;
  spCost: number;
  initialSp: number;
  /** Duration in beats (0 = instant burst) */
  durationBeats: number;
  autoTrigger: boolean;
  /** Multiplier or parameter values handled by combat engine */
  atkMultiplier?: number;
  intervalMultiplier?: number;
  dpGain?: number;
  shieldAmount?: number;
  freezeBeats?: number;
  hits?: number;
  extraTargets?: number;
  healMultiplier?: number;
  aoeRadius?: number;
  pullStrength?: number;
}

export interface OperatorDef {
  id: string;
  name: string;
  codename: string;
  opClass: OperatorClass;
  placement: PlacementType;
  rarity: 3 | 4 | 5 | 6;
  cost: number;
  redeployBeats: number;
  blockCount: number;
  maxHp: number;
  atk: number;
  def: number;
  res: number;
  /** Fires every N 16th-note steps (4 = quarter note, 2 = 8th note, 8 = half note) */
  attackStepInterval: number;
  /** Default step phase offset within 0..15 */
  defaultStepOffset: number;
  damageType: DamageType;
  /** Relative tiles covered when facing RIGHT (+col) */
  range: RangeOffset[];
  /** Audio timbre key */
  soundProfile: string;
  /** Preferred scale degree index */
  noteDegree: number;
  octave: number;
  /** Special mechanics tags */
  traits: string[];
  color: string;
  accentColor: string;
  skill1: SkillDef;
  skill2: SkillDef;
  description: string;
  unlockCost: number;
}

export interface OperatorInstance {
  uid: string;
  defId: string;
  col: number;
  row: number;
  facing: Direction;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  res: number;
  blockCount: number;
  blockedEnemyIds: string[];
  sp: number;
  maxSp: number;
  activeSkillIndex: 1 | 2;
  skillActiveRemainingBeats: number;
  skillQueued: boolean;
  skillPerfectBonus: boolean;
  autoSkill: boolean;
  shield: number;
  /** Step offset (0..15) in the 16-step sequencer */
  stepOffset: number;
  /** Last step this operator fired for visual flash */
  lastFiredStep: number;
  lastFiredTime: number;
  /** Laser ramp-up stack */
  rampTargetId: string | null;
  rampStacks: number;
  /** Level / Elite progression */
  level: number;
  elite: 0 | 1;
  /** Total damage/healing done in this stage */
  totalDamage: number;
  totalHeal: number;
}

export type EnemyTrait =
  | 'flying'
  | 'stealth'
  | 'explosive'
  | 'summoner'
  | 'aura_haste'
  | 'healer'
  | 'elite'
  | 'boss';

export interface BossPhase2Config {
  hpThreshold: number; // e.g., 0.5
  newBpm: number;
  newScale: ScaleType;
  atkMultiplier: number;
  speedMultiplier: number;
  shieldOnTrigger: number;
  announcement: string;
}

export interface EnemyDef {
  id: string;
  name: string;
  maxHp: number;
  atk: number;
  def: number;
  res: number;
  /** Tiles per beat */
  speed: number;
  /** Attacks every N 16th steps when blocked */
  attackStepInterval: number;
  /** Life points deducted if leaked */
  lifeCost: number;
  /** DP bonus if killed by DP-on-kill operator or general gold/score */
  scoreValue: number;
  traits: EnemyTrait[];
  color: string;
  accentColor: string;
  radius: number;
  description: string;
  bossPhase2?: BossPhase2Config;
}

export interface EnemyInstance {
  uid: string;
  defId: string;
  x: number; // grid float coords (col + 0.5 = tile center)
  y: number; // grid float coords (row + 0.5 = tile center)
  hp: number;
  maxHp: number;
  shield: number;
  atk: number;
  def: number;
  res: number;
  baseSpeed: number;
  path: GridPos[];
  pathIndex: number;
  blockedByOperatorUid: string | null;
  /** Status effects (remaining beats) */
  slowBeats: number;
  slowFactor: number;
  freezeBeats: number;
  poisonBeats: number;
  poisonDps: number;
  revealedBeats: number;
  hasteBuffed: boolean;
  /** Boss phase tracking */
  phase: 1 | 2;
  /** Visual hit flash */
  hitFlash: number;
  /** Step counter for attack / summon / heal */
  stepCounter: number;
  dead: boolean;
  leaked: boolean;
  /** Spawn animation progress 0..1 */
  spawnProgress: number;
}

export interface WaveSpawnEntry {
  enemyId: string;
  /** Beat number (quarter notes since battle start) when spawn begins */
  startBeat: number;
  count: number;
  /** Beats between each enemy in this group */
  intervalBeats: number;
  spawnIndex: number;
  goalIndex?: number;
  /** If true, shifts spawn by +0.5 beat (off-beat) */
  offBeat?: boolean;
}

export interface StageDef {
  id: string;
  chapter: number;
  index: number;
  name: string;
  subtitle: string;
  bpm: number;
  scale: ScaleType;
  rootNote: string; // e.g., 'C', 'D', 'A', 'F#'
  initialDp: number;
  maxLives: number;
  deployLimit: number;
  /** Grid encoded as array of strings:
   *  '.' = ground, '#' = high, '_' = road, 'S' = spawn, 'G' = goal, 'X' = wall, ' ' = void
   */
  layout: string[];
  spawns: WaveSpawnEntry[];
  theme: 'harbor' | 'foundry' | 'spire';
  recommendedLevel: number;
  rewardCurrency: number;
  isBossStage?: boolean;
  isDaily?: boolean;
  isEndless?: boolean;
  isRoguelike?: boolean;
}

export type DifficultyId = 'easy' | 'normal' | 'hard' | 'nightmare';

export interface DifficultyConfig {
  id: DifficultyId;
  name: string;
  description: string;
  enemyHpMult: number;
  enemyAtkMult: number;
  enemyCountMult: number;
  bpmOffset: number;
  initialDpOffset: number;
  rewardMult: number;
}

export interface ContractTag {
  id: string;
  name: string;
  description: string;
  risk: number; // 1..3
  category: 'enemy' | 'rhythm' | 'deploy' | 'special';
  enemyHpMult?: number;
  enemyAtkMult?: number;
  bpmMult?: number;
  dpRegenMult?: number;
  offBeatSpawns?: boolean;
  extraStealth?: boolean;
  deployLimitDelta?: number;
  maxLivesCap?: number;
  bossEnrage?: boolean;
}

export interface RelicDef {
  id: string;
  name: string;
  rarity: 'common' | 'rare' | 'epic';
  icon: string;
  description: string;
  flavor: string;
  cost: number;
  effect: {
    bpmDelta?: number;
    initialDpDelta?: number;
    classAtkMult?: Partial<Record<OperatorClass, number>>;
    globalAtkMult?: number;
    globalHpMult?: number;
    spRateMult?: number;
    skillDurationMult?: number;
    vanguardBlockDelta?: number;
    extraLives?: number;
    redeployMult?: number;
    perfectBonusDelta?: number;
    dpOnKillAll?: number;
    slowStrengthBonus?: number;
    poisonBonus?: number;
  };
}

export type BattleState = 'idle' | 'playing' | 'paused' | 'victory' | 'defeat';

export interface BattleResult {
  stageId: string;
  victory: boolean;
  stars: 0 | 1 | 2 | 3;
  rhythmGrade: 'S' | 'A' | 'B' | 'C';
  leaks: number;
  kills: number;
  totalEnemies: number;
  perfectSkills: number;
  totalSkills: number;
  maxCombo: number;
  riskLevel: number;
  difficulty: DifficultyId;
  currencyEarned: number;
  expEarned: number;
  durationBeats: number;
  recordedPattern: SequencerRecordEvent[];
}

export interface SequencerRecordEvent {
  bar: number;
  step: number;
  operatorId: string;
  soundProfile: string;
  note: string;
  isSkill: boolean;
}

export interface OperatorProgress {
  unlocked: boolean;
  level: number;
  exp: number;
  elite: 0 | 1;
  selectedSkill: 1 | 2;
}

export interface StageClearRecord {
  stars: 0 | 1 | 2 | 3;
  bestGrade: 'S' | 'A' | 'B' | 'C';
  highestRisk: number;
  bestDifficulty: DifficultyId;
}

export interface SaveData {
  version: number;
  currency: number; // 声波结晶 (Sound Crystals)
  operators: Record<string, OperatorProgress>;
  squad: string[]; // up to 8 operator IDs
  stageRecords: Record<string, StageClearRecord>;
  unlockedScales: ScaleType[];
  endlessBestWave: number;
  endlessBestScore: number;
  dailyRecords: Record<string, { score: number; stars: number }>;
  achievements: Record<string, boolean>;
  discoveredEnemies: string[];
  discoveredRelics: string[];
  stats: {
    totalKills: number;
    totalPerfectSkills: number;
    totalStagesCleared: number;
    roguelikeClears: number;
    highestRiskCleared: number;
  };
  settings: {
    masterVolume: number;
    sfxVolume: number;
    backingVolume: number;
    muted: boolean;
    autoSkillDefault: boolean;
    showDamageNumbers: boolean;
    screenShake: boolean;
  };
}
