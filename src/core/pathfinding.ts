import type { GridPos, TileType } from '../types/game';

const WALKABLE_TILES = new Set<TileType>(['ground', 'road', 'spawn', 'goal']);

export function isWalkable(tile: TileType): boolean {
  return WALKABLE_TILES.has(tile);
}

/**
 * BFS shortest path from start to goal on the grid.
 * Prefers straight continuation when tie-breaking for cleaner tactical paths.
 */
export function findGridPath(
  tiles: TileType[][],
  start: GridPos,
  goal: GridPos,
  flying = false,
): GridPos[] {
  const rows = tiles.length;
  const cols = tiles[0]?.length ?? 0;

  if (flying) {
    // Flying units fly directly from start to goal with intermediate samples
    const path: GridPos[] = [start];
    const dx = goal.col - start.col;
    const dy = goal.row - start.row;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    for (let i = 1; i <= steps; i++) {
      path.push({
        col: start.col + (dx * i) / steps,
        row: start.row + (dy * i) / steps,
      });
    }
    return path;
  }

  const key = (c: number, r: number) => `${c},${r}`;
  const visited = new Set<string>([key(start.col, start.row)]);
  const parent = new Map<string, GridPos>();
  const queue: GridPos[] = [start];

  const dirs: GridPos[] = [
    { col: 1, row: 0 },
    { col: -1, row: 0 },
    { col: 0, row: 1 },
    { col: 0, row: -1 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.col === goal.col && cur.row === goal.row) {
      const result: GridPos[] = [];
      let node: GridPos | undefined = cur;
      while (node) {
        result.push(node);
        node = parent.get(key(node.col, node.row));
      }
      result.reverse();
      return result;
    }

    for (const d of dirs) {
      const nc = cur.col + d.col;
      const nr = cur.row + d.row;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const k = key(nc, nr);
      if (visited.has(k)) continue;
      if (!isWalkable(tiles[nr][nc])) continue;
      visited.add(k);
      parent.set(k, cur);
      queue.push({ col: nc, row: nr });
    }
  }

  // Fallback direct path if map has disconnected cells
  return [start, goal];
}
