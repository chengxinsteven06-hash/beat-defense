import type { EnemyDef } from '../types/game';

export const ENEMIES: Record<string, EnemyDef> = {
  grunt: {
    id: 'grunt',
    name: '节拍步兵',
    maxHp: 320,
    atk: 45,
    def: 15,
    res: 0,
    speed: 0.45,
    attackStepInterval: 8,
    lifeCost: 1,
    scoreValue: 100,
    traits: [],
    color: '#e04f5f',
    accentColor: '#ff9aa2',
    radius: 0.28,
    description: '最基础的失谐单位，沿着节拍稳定推进。',
  },
  runner: {
    id: 'runner',
    name: '切分突击犬',
    maxHp: 190,
    atk: 38,
    def: 5,
    res: 0,
    speed: 0.85,
    attackStepInterval: 4,
    lifeCost: 1,
    scoreValue: 120,
    traits: [],
    color: '#f59e0b',
    accentColor: '#fde68a',
    radius: 0.24,
    description: '高移速单位，容易在阵线空档期穿透防线。',
  },
};

export function getEnemyDef(id: string): EnemyDef {
  return ENEMIES[id] ?? ENEMIES.grunt;
}
