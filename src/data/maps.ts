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
      { enemyId: 'runner', startBeat: 28, count: 3, intervalBeats: 4, spawnIndex: 0 },
      { enemyId: 'grunt', startBeat: 42, count: 6, intervalBeats: 4, spawnIndex: 0 },
    ],
  },
  {
    id: '1-8',
    chapter: 1,
    index: 8,
    name: '1-8 港湾终响 [BOSS]',
    subtitle: '迎战节拍粉碎者！小心二阶段提速与小调切换',
    bpm: 114,
    scale: 'major',
    rootNote: 'D',
    initialDp: 22,
    maxLives: 3,
    deployLimit: 8,
    theme: 'harbor',
    recommendedLevel: 5,
    rewardCurrency: 320,
    isBossStage: true,
    layout: [
      'XXXXXXXXXXXX',
      'X##..##..##X',
      'S__......__G',
      'X##.#..#.##X',
      'S__......__G',
      'X##..##..##X',
      'XXXXXXXXXXXX',
    ],
    spawns: [
      { enemyId: 'grunt', startBeat: 4, count: 5, intervalBeats: 5, spawnIndex: 0 },
      { enemyId: 'drone', startBeat: 16, count: 3, intervalBeats: 6, spawnIndex: 1 },
      { enemyId: 'heavy', startBeat: 28, count: 2, intervalBeats: 8, spawnIndex: 0 },
      { enemyId: 'stealth', startBeat: 36, count: 2, intervalBeats: 6, spawnIndex: 1 },
      { enemyId: 'boss_ch1', startBeat: 48, count: 1, intervalBeats: 1, spawnIndex: 0 },
      { enemyId: 'runner', startBeat: 54, count: 4, intervalBeats: 5, spawnIndex: 1 },
    ],
  },
];

export function getStageById(id: string): StageDef {
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}
