import type {
  BattleResult,
  BattleState,
  DamageType,
  EnemyInstance,
  OperatorInstance,
  ScaleType,
} from '../types/game';

export interface GameEvents {
  'beat:step': { step: number; beat: number; bar: number; totalSteps: number; isDownbeat: boolean; isQuarter: boolean };
  'beat:bpmChanged': { bpm: number; scale: ScaleType; rootNote: string };
  'battle:stateChanged': { state: BattleState };
  'battle:ended': { result: BattleResult };
  'battle:bossPhase2': { enemy: EnemyInstance; announcement: string; newBpm: number; newScale: ScaleType };
  'operator:deployed': { operator: OperatorInstance };
  'operator:retreated': { operator: OperatorInstance; refundedDp: number };
  'operator:died': { operator: OperatorInstance };
  'operator:fired': {
    operator: OperatorInstance;
    targets: EnemyInstance[];
    note: string;
    isSkill: boolean;
    vfxType: string;
  };
  'operator:healed': {
    operator: OperatorInstance;
    target: OperatorInstance;
    amount: number;
    note: string;
  };
  'operator:skillTriggered': {
    operator: OperatorInstance;
    skillName: string;
    isPerfect: boolean;
  };
  'enemy:spawned': { enemy: EnemyInstance };
  'enemy:damaged': {
    enemy: EnemyInstance;
    amount: number;
    damageType: DamageType;
    isCrit?: boolean;
  };
  'enemy:died': { enemy: EnemyInstance; killerId?: string; explosion?: boolean };
  'enemy:leaked': { enemy: EnemyInstance; livesRemaining: number };
  'vfx:projectile': {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    color: string;
    kind: 'arrow' | 'mortar' | 'lightning' | 'laser' | 'ice' | 'poison' | 'gravity' | 'slash' | 'slam' | 'heal';
    extraPoints?: Array<{ x: number; y: number }>;
    radius?: number;
  };
  'vfx:floatingText': {
    x: number;
    y: number;
    text: string;
    color: string;
    scale?: number;
  };
  'vfx:shake': { intensity: number; durationMs: number };
  'ui:toast': { text: string; tone?: 'info' | 'warn' | 'perfect' | 'boss' };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Listener<unknown>>>();

  on<K extends keyof GameEvents>(event: K, listener: Listener<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<unknown>);
    return () => this.off(event, listener);
  }

  off<K extends keyof GameEvents>(event: K, listener: Listener<GameEvents[K]>): void {
    this.listeners.get(event)?.delete(listener as Listener<unknown>);
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      listener(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
