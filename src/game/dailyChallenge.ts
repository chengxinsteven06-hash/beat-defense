import type { ContractTag, ScaleType, StageDef } from '../types/game';
import { getTodayDateKey, hashStringToSeed, SeededRng } from '../core/rng';
import { STAGES } from '../data/maps';
import { VARIATION_CONTRACTS } from '../data/difficulties';

export interface DailyChallengeInfo {
  dateKey: string;
  seed: number;
  stage: StageDef;
  contracts: ContractTag[];
  totalRisk: number;
}

const DAILY_SCALES: ScaleType[] = ['major', 'minor', 'dorian', 'pentatonic', 'phrygian'];
const DAILY_ROOTS = ['C', 'D', 'E', 'F', 'G', 'A'];

export function getDailyChallenge(dateKey = getTodayDateKey()): DailyChallengeInfo {
  const seed = hashStringToSeed(`beat-defense-daily-${dateKey}`);
  const rng = new SeededRng(seed);

  const base = rng.pick(STAGES);
  const scale = rng.pick(DAILY_SCALES);
  const rootNote = rng.pick(DAILY_ROOTS);
  const bpmTwist = rng.int(-4, 10);

  // Pick 3 non-conflicting contracts (avoid picking both c_hp1 & c_hp2 or both bpm1 & bpm2)
  const shuffled = rng.shuffle(VARIATION_CONTRACTS);
  const contracts: ContractTag[] = [];
  for (const c of shuffled) {
    if (contracts.length >= 3) break;
    if (c.id === 'c_hp2' && contracts.some((x) => x.id === 'c_hp1')) continue;
    if (c.id === 'c_hp1' && contracts.some((x) => x.id === 'c_hp2')) continue;
    if (c.id === 'c_bpm2' && contracts.some((x) => x.id === 'c_bpm1')) continue;
    if (c.id === 'c_bpm1' && contracts.some((x) => x.id === 'c_bpm2')) continue;
    contracts.push(c);
  }

  const totalRisk = contracts.reduce((sum, c) => sum + c.risk, 0);

  const stage: StageDef = {
    ...base,
    id: `daily_${dateKey}`,
    name: `每日挑战 · ${dateKey} (${base.name})`,
    bpm: Math.max(96, Math.min(158, base.bpm + bpmTwist)),
    scale,
    rootNote,
    rewardCurrency: 320 + totalRisk * 35,
    isDaily: true,
  };

  return {
    dateKey,
    seed,
    stage,
    contracts,
    totalRisk,
  };
}
