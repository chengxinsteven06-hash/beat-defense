import type { StageDef } from '../types/game';

export const STAGES: StageDef[] = [
  {
    id: '1-1',
    chapter: 1,
    index: 1,
    name: '1-1 启拍序曲',
    subtitle: '掌握地面阻挡与高台输出的节拍合奏',
    bpm: 108,
    scale: 'major',
    rootNote: 'C',
    initialDp: 16,
    maxLives: 3,
    deployLimit: 6,
    theme: 'harbor',
    recommendedLevel: 1,
    rewardCurrency: 120,
    layout: [
      'XXXXXXXXXXXX',
      'X##.##..##XX',
      'S___.....__G',
      'X##.#..#.##X',
      'X...#..#...X',
      'X##.____.##X',
      'XXXXXXXXXXXX',
    ],
    spawns: [
      { enemyId: 'grunt', startBeat: 4, count: 4, intervalBeats: 6, spawnIndex: 0 },
      { enemyId: 'runner', startBeat: 30, count: 3, intervalBeats: 4, spawnIndex: 0 },
      { enemyId: 'grunt', startBeat: 44, count: 6, intervalBeats: 4, spawnIndex: 0 },
    ],
  },
];

export function getStageById(id: string): StageDef {
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}
