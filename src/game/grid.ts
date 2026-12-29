import type { Direction, GridPos, PlacementType, RangeOffset, TileType } from '../types/game';
import { findGridPath } from '../core/pathfinding';

const CHAR_TO_TILE: Record<string, TileType> = {
  '.': 'ground',
  '#': 'high',
  '_': 'road',
  'S': 'spawn',
  'G': 'goal',
  'X': 'wall',
  ' ': 'void',
};

export class GridMap {
  readonly rows: number;
  readonly cols: number;
  readonly tiles: TileType[][];
  readonly spawns: GridPos[] = [];
  readonly goals: GridPos[] = [];
  private pathCache = new Map<string, GridPos[]>();

  constructor(layout: string[]) {
    this.rows = layout.length;
    this.cols = Math.max(...layout.map((r) => r.length));
    this.tiles = [];

    for (let r = 0; r < this.rows; r++) {
      const rowStr = layout[r] ?? '';
      const row: TileType[] = [];
      for (let c = 0; c < this.cols; c++) {
        const ch = rowStr[c] ?? ' ';
        const tile = CHAR_TO_TILE[ch] ?? 'void';
        row.push(tile);
        if (tile === 'spawn') this.spawns.push({ col: c, row: r });
        if (tile === 'goal') this.goals.push({ col: c, row: r });
      }
      this.tiles.push(row);
    }
  }

  getTile(col: number, row: number): TileType {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
      return 'void';
    }
    return this.tiles[row][col];
  }

  isInBounds(col: number, row: number): boolean {
    return row >= 0 && row < this.rows && col >= 0 && col < this.cols;
  }

  canPlace(col: number, row: number, placement: PlacementType): boolean {
    const tile = this.getTile(col, row);
    if (placement === 'melee') return tile === 'ground';
    if (placement === 'ranged') return tile === 'high';
    if (placement === 'both') return tile === 'ground' || tile === 'high';
    return false;
  }

  getPath(spawnIndex: number, goalIndex = 0, flying = false): GridPos[] {
    const sIdx = Math.min(Math.max(0, spawnIndex), Math.max(0, this.spawns.length - 1));
    const gIdx = Math.min(Math.max(0, goalIndex), Math.max(0, this.goals.length - 1));
    const key = `${sIdx}:${gIdx}:${flying ? 'fly' : 'gnd'}`;
    const cached = this.pathCache.get(key);
    if (cached) return cached;

    const start = this.spawns[sIdx] ?? { col: 0, row: 0 };
    const goal = this.goals[gIdx] ?? { col: this.cols - 1, row: this.rows - 1 };
    const path = findGridPath(this.tiles, start, goal, flying);
    this.pathCache.set(key, path);
    return path;
  }

  /** Transform relative range offsets according to facing direction */
  static getAttackTiles(
    originCol: number,
    originRow: number,
    facing: Direction,
    range: RangeOffset[],
  ): GridPos[] {
    return range.map(({ dx, dy }) => {
      switch (facing) {
        case 'right':
          return { col: originCol + dx, row: originRow + dy };
        case 'left':
          return { col: originCol - dx, row: originRow - dy };
        case 'down':
          return { col: originCol - dy, row: originRow + dx };
        case 'up':
          return { col: originCol + dy, row: originRow - dx };
      }
    });
  }
}
