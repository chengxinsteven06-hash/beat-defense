import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { GameEngine } from '../game/engine';
import type { GridPos, TileType } from '../types/game';
import { getEnemyDef } from '../data/enemies';

export const VIRTUAL_WIDTH = 640;
export const VIRTUAL_HEIGHT = 360;

interface ThemePalette {
  bg: number;
  wall: number;
  wallTop: number;
  ground: number;
  groundBorder: number;
  high: number;
  highTop: number;
  road: number;
  spawn: number;
  goal: number;
  accent: number;
}

const THEMES: Record<'harbor' | 'foundry' | 'spire', ThemePalette> = {
  harbor: {
    bg: 0x0b1020,
    wall: 0x161f33,
    wallTop: 0x243352,
    ground: 0x1e2c44,
    groundBorder: 0x355078,
    high: 0x2f4368,
    highTop: 0x4b6a9e,
    road: 0x162134,
    spawn: 0xc8374b,
    goal: 0x2890e8,
    accent: 0x3ee8ff,
  },
  foundry: {
    bg: 0x140d10,
    wall: 0x291a1d,
    wallTop: 0x43292e,
    ground: 0x332224,
    groundBorder: 0x623d3f,
    high: 0x4d3032,
    highTop: 0x7b4a46,
    road: 0x231719,
    spawn: 0xe6492d,
    goal: 0x38bdf8,
    accent: 0xff9a3c,
  },
  spire: {
    bg: 0x0d0a1a,
    wall: 0x1e1636,
    wallTop: 0x35275c,
    ground: 0x251c42,
    groundBorder: 0x4c3a80,
    high: 0x3a2c66,
    highTop: 0x6550a8,
    road: 0x18122b,
    spawn: 0xe11d74,
    goal: 0x34d399,
    accent: 0xc084fc,
  },
};

export class GameRenderer {
  app!: Application;
  private root = new Container();
  private mapLayer = new Container();
  private entityLayer = new Container();
  private vfxLayer = new Container();

  private mapGraphics = new Graphics();
  private pulseGraphics = new Graphics();
  private entityGraphics = new Graphics();

  tileSize = 36;
  offsetX = 0;
  offsetY = 0;
  private beatPulse = 0;
  private initialized = false;

  async init(container: HTMLElement): Promise<void> {
    this.app = new Application();
    await this.app.init({
      width: VIRTUAL_WIDTH,
      height: VIRTUAL_HEIGHT,
      backgroundColor: 0x0b1020,
      antialias: false,
      roundPixels: true,
      resolution: 1,
    });

    const canvas = this.app.canvas;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.objectFit = 'contain';
    canvas.style.imageRendering = 'pixelated';
    container.innerHTML = '';
    container.appendChild(canvas);

    this.mapLayer.addChild(this.mapGraphics, this.pulseGraphics);
    this.entityLayer.addChild(this.entityGraphics);
    this.root.addChild(this.mapLayer, this.entityLayer, this.vfxLayer);
    this.app.stage.addChild(this.root);

    this.initialized = true;
  }

  triggerBeatPulse(isDownbeat: boolean): void {
    this.beatPulse = isDownbeat ? 1.0 : 0.55;
  }

  computeLayout(engine: GameEngine): void {
    if (!engine.map) return;
    const availW = VIRTUAL_WIDTH - 24;
    const availH = VIRTUAL_HEIGHT - 96; // Reserve top HUD + bottom sequencer strip
    this.tileSize = Math.floor(
      Math.min(availW / engine.map.cols, availH / engine.map.rows, 42),
    );
    const mapW = this.tileSize * engine.map.cols;
    const mapH = this.tileSize * engine.map.rows;
    this.offsetX = Math.floor((VIRTUAL_WIDTH - mapW) / 2);
    this.offsetY = Math.floor((VIRTUAL_HEIGHT - 74 - mapH) / 2) + 26;
  }

  gridToPixel(col: number, row: number): { x: number; y: number } {
    return {
      x: this.offsetX + col * this.tileSize,
      y: this.offsetY + row * this.tileSize,
    };
  }

  clientToGrid(clientX: number, clientY: number): GridPos | null {
    if (!this.initialized) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    // Account for object-fit: contain aspect ratio
    const canvasAspect = VIRTUAL_WIDTH / VIRTUAL_HEIGHT;
    const rectAspect = rect.width / rect.height;
    let drawW = rect.width;
    let drawH = rect.height;
    let padX = 0;
    let padY = 0;
    if (rectAspect > canvasAspect) {
      drawW = rect.height * canvasAspect;
      padX = (rect.width - drawW) / 2;
    } else {
      drawH = rect.width / canvasAspect;
      padY = (rect.height - drawH) / 2;
    }
    const vx = ((clientX - rect.left - padX) / drawW) * VIRTUAL_WIDTH;
    const vy = ((clientY - rect.top - padY) / drawH) * VIRTUAL_HEIGHT;
    const col = Math.floor((vx - this.offsetX) / this.tileSize);
    const row = Math.floor((vy - this.offsetY) / this.tileSize);
    return { col, row };
  }

  render(engine: GameEngine, dtSeconds: number): void {
    if (!this.initialized || !engine.map) return;

    this.beatPulse = Math.max(0, this.beatPulse - dtSeconds * 3.5);
    this.computeLayout(engine);

    const palette = THEMES[engine.stage?.theme ?? 'harbor'];
    this.drawMap(engine, palette);
    this.drawEntities(engine);
  }

  private drawMap(engine: GameEngine, palette: ThemePalette): void {
    const g = this.mapGraphics;
    const pg = this.pulseGraphics;
    g.clear();
    pg.clear();

    // Backdrop
    g.rect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT).fill(palette.bg);

    const ts = this.tileSize;
    for (let r = 0; r < engine.map.rows; r++) {
      for (let c = 0; c < engine.map.cols; c++) {
        const tile: TileType = engine.map.tiles[r][c];
        if (tile === 'void') continue;
        const x = this.offsetX + c * ts;
        const y = this.offsetY + r * ts;

        if (tile === 'wall') {
          g.rect(x, y, ts, ts).fill(palette.wall);
          g.rect(x + 1, y + 1, ts - 2, ts - 5).fill(palette.wallTop);
        } else if (tile === 'ground') {
          g.rect(x, y, ts, ts).fill(palette.ground);
          g.rect(x + 1, y + 1, ts - 2, ts - 2).stroke({ width: 1, color: palette.groundBorder, alpha: 0.7 });
          // Small deployable diamond indicator
          g.rect(x + Math.floor(ts / 2) - 1, y + Math.floor(ts / 2) - 1, 2, 2).fill({ color: palette.accent, alpha: 0.25 });
        } else if (tile === 'high') {
          // Elevated platform with 3D pixel bevel
          g.rect(x, y, ts, ts).fill(palette.high);
          g.rect(x + 2, y + 1, ts - 4, ts - 5).fill(palette.highTop);
          g.rect(x + 2, y + 1, ts - 4, 2).fill({ color: 0xffffff, alpha: 0.16 });
        } else if (tile === 'road') {
          g.rect(x, y, ts, ts).fill(palette.road);
          g.rect(x + 1, y + 1, ts - 2, ts - 2).stroke({ width: 1, color: 0x0b111d, alpha: 0.8 });
        } else if (tile === 'spawn') {
          g.rect(x, y, ts, ts).fill(palette.spawn);
          g.rect(x + 3, y + 3, ts - 6, ts - 6).stroke({ width: 2, color: 0xffb3c1 });
        } else if (tile === 'goal') {
          g.rect(x, y, ts, ts).fill(palette.goal);
          g.rect(x + 3, y + 3, ts - 6, ts - 6).stroke({ width: 2, color: 0xb3e5ff });
        }
      }
    }

    // Draw subtle path preview line + beat-synced pulse
    for (let i = 0; i < engine.map.spawns.length; i++) {
      const path = engine.map.getPath(i, 0, false);
      if (path.length >= 2) {
        pg.moveTo(
          this.offsetX + (path[0].col + 0.5) * ts,
          this.offsetY + (path[0].row + 0.5) * ts,
        );
        for (let j = 1; j < path.length; j++) {
          pg.lineTo(
            this.offsetX + (path[j].col + 0.5) * ts,
            this.offsetY + (path[j].row + 0.5) * ts,
          );
        }
        pg.stroke({
          width: 2,
          color: palette.accent,
          alpha: 0.14 + this.beatPulse * 0.25,
        });
      }
    }
  }

  private drawEntities(engine: GameEngine): void {
    const g = this.entityGraphics;
    g.clear();

    const ts = this.tileSize;
    const bounce = Math.round(this.beatPulse * 2);

    for (const enemy of engine.enemies) {
      const def = getEnemyDef(enemy.defId);
      const px = Math.round(this.offsetX + enemy.x * ts);
      const py = Math.round(this.offsetY + enemy.y * ts);
      const r = Math.max(5, Math.round(def.radius * ts));

      // Shadow
      g.ellipse(px, py + r - 1, r * 0.85, Math.max(2, r * 0.35)).fill({ color: 0x000000, alpha: 0.45 });

      // Pixelated enemy body
      const color = enemy.hitFlash > 0.1 ? 0xffffff : parseInt(def.color.replace('#', ''), 16);
      const accent = parseInt(def.accentColor.replace('#', ''), 16);
      g.rect(px - r, py - r - bounce, r * 2, r * 2).fill(color);
      g.rect(px - r + 2, py - r + 2 - bounce, r * 2 - 4, 3).fill(accent);
      // Eyes
      g.rect(px - 3, py - 2 - bounce, 2, 2).fill(0x0b0d14);
      g.rect(px + 2, py - 2 - bounce, 2, 2).fill(0x0b0d14);

      // HP bar
      const barW = Math.max(16, r * 2 + 4);
      const hpRatio = Math.max(0, enemy.hp / enemy.maxHp);
      g.rect(px - Math.floor(barW / 2), py - r - 6 - bounce, barW, 3).fill(0x111827);
      g.rect(px - Math.floor(barW / 2), py - r - 6 - bounce, Math.round(barW * hpRatio), 3).fill(0xef4444);
    }
  }

  destroy(): void {
    if (this.initialized) {
      this.app.destroy(true);
      this.initialized = false;
    }
  }
}

export const PIXEL_TEXT_STYLE = new TextStyle({
  fontFamily: '"JetBrains Mono", Consolas, monospace',
  fontSize: 10,
  fill: 0xffffff,
});

export function createPixelText(content: string): Text {
  return new Text({ text: content, style: PIXEL_TEXT_STYLE });
}
