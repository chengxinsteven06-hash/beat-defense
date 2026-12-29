import { Application, Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import type { GameEngine } from '../game/engine';
import type { Direction, GridPos, OperatorInstance, TileType } from '../types/game';
import { GridMap } from '../game/grid';
import { getEnemyDef } from '../data/enemies';
import { getOperatorDef } from '../data/operators';
import { getEnemyTexture, getOperatorTexture } from './pixelSprites';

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
  ambientColor: number;
}

const THEMES: Record<'harbor' | 'foundry' | 'spire', ThemePalette> = {
  harbor: {
    bg: 0x080d1a,
    wall: 0x131b2e,
    wallTop: 0x223254,
    ground: 0x1c2a42,
    groundBorder: 0x355078,
    high: 0x2c4066,
    highTop: 0x4c6ea8,
    road: 0x121c2e,
    spawn: 0xc8374b,
    goal: 0x2890e8,
    accent: 0x3ee8ff,
    ambientColor: 0x3ee8ff,
  },
  foundry: {
    bg: 0x130b0e,
    wall: 0x27171a,
    wallTop: 0x45282d,
    ground: 0x322023,
    groundBorder: 0x693e40,
    high: 0x4c2e30,
    highTop: 0x804b46,
    road: 0x1f1416,
    spawn: 0xe6492d,
    goal: 0x38bdf8,
    accent: 0xff9a3c,
    ambientColor: 0xff7b33,
  },
  spire: {
    bg: 0x0b0817,
    wall: 0x1b1333,
    wallTop: 0x33245c,
    ground: 0x221940,
    groundBorder: 0x513b8c,
    high: 0x382866,
    highTop: 0x684fb0,
    road: 0x150f29,
    spawn: 0xe11d74,
    goal: 0x34d399,
    accent: 0xc084fc,
    ambientColor: 0xc084fc,
  },
};

interface ActiveVfx {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: number;
  kind: string;
  extraPoints?: Array<{ x: number; y: number }>;
  radius?: number;
  life: number;
  maxLife: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

interface FloatingLabel {
  textObj: Text;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
}

export interface RenderOverlayState {
  selectedCardDefId: string | null;
  hoverGrid: GridPos | null;
  pendingDeploy: { defId: string; col: number; row: number; facing: Direction } | null;
  inspectedOperatorUid: string | null;
}

export class GameRenderer {
  app!: Application;
  private root = new Container();
  private mapLayer = new Container();
  private highlightLayer = new Container();
  private entityBackGraphics = new Graphics();
  private spriteContainer = new Container();
  private entityFrontGraphics = new Graphics();
  private vfxLayer = new Container();
  private textLayer = new Container();

  private mapGraphics = new Graphics();
  private pulseGraphics = new Graphics();
  private highlightGraphics = new Graphics();
  private vfxGraphics = new Graphics();
  private particleGraphics = new Graphics();

  private operatorSprites = new Map<string, Sprite>();
  private enemySprites = new Map<string, Sprite>();

  private activeVfx: ActiveVfx[] = [];
  private particles: Particle[] = [];
  private ambientMotes: AmbientMote[] = [];
  private floatingLabels: FloatingLabel[] = [];

  tileSize = 36;
  offsetX = 0;
  offsetY = 0;
  private beatPulse = 0;
  private animTime = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private initialized = false;
  showDamageNumbers = true;
  enableScreenShake = true;

  overlay: RenderOverlayState = {
    selectedCardDefId: null,
    hoverGrid: null,
    pendingDeploy: null,
    inspectedOperatorUid: null,
  };

  async init(container: HTMLElement): Promise<void> {
    this.app = new Application();
    await this.app.init({
      width: VIRTUAL_WIDTH,
      height: VIRTUAL_HEIGHT,
      backgroundColor: 0x080d1a,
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
    this.highlightLayer.addChild(this.highlightGraphics);
    this.vfxLayer.addChild(this.vfxGraphics, this.particleGraphics);
    this.root.addChild(
      this.mapLayer,
      this.highlightLayer,
      this.entityBackGraphics,
      this.spriteContainer,
      this.entityFrontGraphics,
      this.vfxLayer,
      this.textLayer,
    );
    this.app.stage.addChild(this.root);

    // Seed ambient background motes
    for (let i = 0; i < 36; i++) {
      this.ambientMotes.push({
        x: Math.random() * VIRTUAL_WIDTH,
        y: Math.random() * VIRTUAL_HEIGHT,
        vx: (Math.random() - 0.5) * 10,
        vy: -8 - Math.random() * 14,
        size: Math.random() > 0.7 ? 2 : 1,
        alpha: 0.15 + Math.random() * 0.35,
      });
    }

    this.initialized = true;
  }

  triggerBeatPulse(isDownbeat: boolean): void {
    this.beatPulse = isDownbeat ? 1.0 : 0.52;
  }

  triggerShake(intensity: number, durationMs: number): void {
    if (!this.enableScreenShake) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, durationMs / 1000);
  }

  spawnParticles(
    gridX: number,
    gridY: number,
    colorHex: string | number,
    count = 8,
    speed = 48,
    gravity = 60,
  ): void {
    const color =
      typeof colorHex === 'string' ? parseInt(colorHex.replace('#', ''), 16) : colorHex;
    const px = this.offsetX + gridX * this.tileSize;
    const py = this.offsetY + gridY * this.tileSize;

    for (let i = 0; i < count; i++) {
      if (this.particles.length > 260) this.particles.shift();
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.85);
      const maxLife = 0.25 + Math.random() * 0.32;
      this.particles.push({
        x: px + (Math.random() - 0.5) * 6,
        y: py + (Math.random() - 0.5) * 6,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 14,
        size: Math.random() > 0.5 ? 2 : 3,
        color,
        life: maxLife,
        maxLife,
        gravity,
      });
    }
  }

  spawnProjectileVfx(payload: {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    color: string;
    kind: string;
    extraPoints?: Array<{ x: number; y: number }>;
    radius?: number;
  }): void {
    const maxLife =
      payload.kind === 'mortar' || payload.kind === 'gravity' || payload.kind === 'poison'
        ? 0.36
        : payload.kind === 'lightning' || payload.kind === 'laser'
          ? 0.24
          : 0.22;
    this.activeVfx.push({
      fromX: payload.fromX,
      fromY: payload.fromY,
      toX: payload.toX,
      toY: payload.toY,
      color: parseInt(payload.color.replace('#', ''), 16),
      kind: payload.kind,
      extraPoints: payload.extraPoints,
      radius: payload.radius,
      life: maxLife,
      maxLife,
    });

    // Accompanying impact particles!
    if (payload.kind === 'mortar') {
      this.spawnParticles(payload.toX, payload.toY, '#fb923c', 16, 72, 95);
      this.spawnParticles(payload.toX, payload.toY, '#fef08a', 8, 52, 40);
    } else if (payload.kind === 'ice') {
      this.spawnParticles(payload.toX, payload.toY, '#67e8f9', 8, 42, 30);
    } else if (payload.kind === 'poison') {
      this.spawnParticles(payload.toX, payload.toY, '#a3e635', 7, 25, -35);
    } else if (payload.kind === 'lightning') {
      this.spawnParticles(payload.toX, payload.toY, '#3ee8ff', 8, 65, 20);
    } else if (payload.kind === 'heal') {
      this.spawnParticles(payload.toX, payload.toY, '#34d399', 6, 22, -30);
    } else {
      this.spawnParticles(payload.toX, payload.toY, payload.color, 5, 45, 55);
    }
  }

  spawnFloatingText(gridX: number, gridY: number, text: string, color: string, scale = 1): void {
    if (!this.initialized) return;
    if (!this.showDamageNumbers && text.startsWith('-')) return;
    if (this.floatingLabels.length > 42) {
      const oldest = this.floatingLabels.shift();
      if (oldest) {
        this.textLayer.removeChild(oldest.textObj);
        oldest.textObj.destroy();
      }
    }
    const style = new TextStyle({
      fontFamily: '"JetBrains Mono", Consolas, monospace',
      fontSize: Math.round(9 * scale),
      fontWeight: 'bold',
      fill: color,
      stroke: { color: 0x05070e, width: 2 },
    });
    const textObj = new Text({ text, style });
    textObj.anchor.set(0.5);
    const px = this.offsetX + gridX * this.tileSize;
    const py = this.offsetY + gridY * this.tileSize;
    textObj.position.set(px, py);
    this.textLayer.addChild(textObj);
    this.floatingLabels.push({
      textObj,
      x: px,
      y: py,
      vy: -22,
      life: 0.65,
      maxLife: 0.65,
    });
  }

  clearVfx(): void {
    this.activeVfx = [];
    this.particles = [];
    for (const lbl of this.floatingLabels) {
      this.textLayer.removeChild(lbl.textObj);
      lbl.textObj.destroy();
    }
    this.floatingLabels = [];
    for (const sp of this.operatorSprites.values()) {
      this.spriteContainer.removeChild(sp);
      sp.destroy();
    }
    this.operatorSprites.clear();
    for (const sp of this.enemySprites.values()) {
      this.spriteContainer.removeChild(sp);
      sp.destroy();
    }
    this.enemySprites.clear();
  }

  computeLayout(engine: GameEngine): void {
    if (!engine.map) return;
    const availW = VIRTUAL_WIDTH - 24;
    const availH = VIRTUAL_HEIGHT - 122;
    this.tileSize = Math.floor(
      Math.min(availW / engine.map.cols, availH / engine.map.rows, 36),
    );
    const mapW = this.tileSize * engine.map.cols;
    const mapH = this.tileSize * engine.map.rows;
    this.offsetX = Math.floor((VIRTUAL_WIDTH - mapW) / 2);
    this.offsetY = Math.floor((VIRTUAL_HEIGHT - 100 - mapH) / 2) + 28;
  }

  clientToVirtual(clientX: number, clientY: number): { vx: number; vy: number } | null {
    if (!this.initialized) return null;
    const rect = this.app.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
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
    return {
      vx: ((clientX - rect.left - padX) / drawW) * VIRTUAL_WIDTH,
      vy: ((clientY - rect.top - padY) / drawH) * VIRTUAL_HEIGHT,
    };
  }

  clientToGrid(clientX: number, clientY: number): GridPos | null {
    const pt = this.clientToVirtual(clientX, clientY);
    if (!pt) return null;
    const col = Math.floor((pt.vx - this.offsetX) / this.tileSize);
    const row = Math.floor((pt.vy - this.offsetY) / this.tileSize);
    return { col, row };
  }

  getDirectionFromTileToClient(col: number, row: number, clientX: number, clientY: number): Direction | null {
    const pt = this.clientToVirtual(clientX, clientY);
    if (!pt) return null;
    const cx = this.offsetX + (col + 0.5) * this.tileSize;
    const cy = this.offsetY + (row + 0.5) * this.tileSize;
    const dx = pt.vx - cx;
    const dy = pt.vy - cy;
    if (Math.hypot(dx, dy) < 6) return null;
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx >= 0 ? 'right' : 'left';
    }
    return dy >= 0 ? 'down' : 'up';
  }

  render(engine: GameEngine, dtSeconds: number): void {
    if (!this.initialized || !engine.map) return;

    this.animTime += dtSeconds;
    this.beatPulse = Math.max(0, this.beatPulse - dtSeconds * 3.5);
    this.computeLayout(engine);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dtSeconds);
      this.root.x = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
      this.root.y = Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity);
    } else {
      this.root.x = 0;
      this.root.y = 0;
      this.shakeIntensity = 0;
    }

    const palette = THEMES[engine.stage?.theme ?? 'harbor'];
    this.drawMap(engine, palette, dtSeconds);
    this.drawHighlights(engine);
    this.drawEntities(engine);
    this.drawVfx(dtSeconds);
  }

  private drawMap(engine: GameEngine, palette: ThemePalette, dtSeconds: number): void {
    const g = this.mapGraphics;
    const pg = this.pulseGraphics;
    g.clear();
    pg.clear();

    g.rect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT).fill(palette.bg);

    // Subtle animated ambient motes behind map
    for (const m of this.ambientMotes) {
      m.x += m.vx * dtSeconds;
      m.y += m.vy * dtSeconds;
      if (m.y < -4) {
        m.y = VIRTUAL_HEIGHT + 4;
        m.x = Math.random() * VIRTUAL_WIDTH;
      }
      if (m.x < 0) m.x = VIRTUAL_WIDTH;
      if (m.x > VIRTUAL_WIDTH) m.x = 0;
      g.rect(Math.round(m.x), Math.round(m.y), m.size, m.size).fill({
        color: palette.ambientColor,
        alpha: m.alpha * (0.6 + this.beatPulse * 0.5),
      });
    }

    const ts = this.tileSize;
    for (let r = 0; r < engine.map.rows; r++) {
      for (let c = 0; c < engine.map.cols; c++) {
        const tile: TileType = engine.map.tiles[r][c];
        if (tile === 'void') continue;
        const x = this.offsetX + c * ts;
        const y = this.offsetY + r * ts;

        if (tile === 'wall') {
          g.rect(x, y, ts, ts).fill(palette.wall);
          g.rect(x + 1, y + 1, ts - 2, ts - 6).fill(palette.wallTop);
          g.rect(x + 3, y + 3, 2, 2).fill({ color: 0xffffff, alpha: 0.1 });
          g.rect(x + ts - 5, y + 3, 2, 2).fill({ color: 0xffffff, alpha: 0.1 });
        } else if (tile === 'ground') {
          g.rect(x, y, ts, ts).fill(palette.ground);
          // Textured stone bevel & corner rivets
          g.rect(x + 1, y + 1, ts - 2, ts - 2).stroke({ width: 1, color: palette.groundBorder, alpha: 0.65 });
          g.rect(x + 3, y + 3, 1, 1).fill({ color: palette.accent, alpha: 0.3 });
          g.rect(x + ts - 4, y + ts - 4, 1, 1).fill({ color: palette.accent, alpha: 0.3 });
          g.rect(x + Math.floor(ts / 2) - 1, y + Math.floor(ts / 2) - 1, 2, 2).fill({
            color: palette.accent,
            alpha: 0.22 + this.beatPulse * 0.16,
          });
        } else if (tile === 'high') {
          // 3D elevated pixel platform
          g.rect(x, y, ts, ts).fill(palette.wall);
          g.rect(x + 1, y + 1, ts - 2, ts - 5).fill(palette.high);
          g.rect(x + 2, y + 2, ts - 4, ts - 8).fill(palette.highTop);
          g.rect(x + 2, y + 2, ts - 4, 2).fill({ color: 0xffffff, alpha: 0.22 });
          // Corner bracket accents
          g.rect(x + 3, y + 4, 3, 1).fill({ color: palette.accent, alpha: 0.45 });
          g.rect(x + ts - 6, y + 4, 3, 1).fill({ color: palette.accent, alpha: 0.45 });
        } else if (tile === 'road') {
          g.rect(x, y, ts, ts).fill(palette.road);
          g.rect(x + 1, y + 1, ts - 2, ts - 2).stroke({ width: 1, color: 0x090e1a, alpha: 0.9 });
          // Center groove dashed pixel
          g.rect(x + Math.floor(ts / 2) - 2, y + Math.floor(ts / 2) - 1, 4, 2).fill({
            color: palette.accent,
            alpha: 0.12 + this.beatPulse * 0.15,
          });
        } else if (tile === 'spawn') {
          g.rect(x, y, ts, ts).fill(palette.spawn);
          g.rect(x + 3, y + 3, ts - 6, ts - 6).fill({ color: 0x450a19, alpha: 0.8 });
          g.rect(x + 3, y + 3, ts - 6, ts - 6).stroke({
            width: 2,
            color: 0xffb3c1,
            alpha: 0.65 + this.beatPulse * 0.35,
          });
          const pulseR = 4 + Math.round(this.beatPulse * 5);
          g.circle(x + ts / 2, y + ts / 2, pulseR).stroke({ width: 1, color: 0xfda4af, alpha: 0.8 });
        } else if (tile === 'goal') {
          g.rect(x, y, ts, ts).fill(palette.goal);
          g.rect(x + 3, y + 3, ts - 6, ts - 6).fill({ color: 0x0a2540, alpha: 0.8 });
          g.rect(x + 3, y + 3, ts - 6, ts - 6).stroke({
            width: 2,
            color: 0xb3e5ff,
            alpha: 0.65 + this.beatPulse * 0.35,
          });
          const pulseR = 4 + Math.round(this.beatPulse * 5);
          g.circle(x + ts / 2, y + ts / 2, pulseR).stroke({ width: 1, color: 0x7dd3fc, alpha: 0.85 });
        }
      }
    }

    // Animated beat-synced path lines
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
          alpha: 0.14 + this.beatPulse * 0.28,
        });
      }
    }
  }

  private drawHighlights(engine: GameEngine): void {
    const g = this.highlightGraphics;
    g.clear();
    const ts = this.tileSize;

    if (this.overlay.selectedCardDefId && !this.overlay.pendingDeploy) {
      const def = getOperatorDef(this.overlay.selectedCardDefId);
      for (let r = 0; r < engine.map.rows; r++) {
        for (let c = 0; c < engine.map.cols; c++) {
          if (engine.map.canPlace(c, r, def.placement) && !engine.getOperatorAt(c, r)) {
            const x = this.offsetX + c * ts;
            const y = this.offsetY + r * ts;
            g.rect(x + 2, y + 2, ts - 4, ts - 4).fill({
              color: 0x34d399,
              alpha: 0.16 + this.beatPulse * 0.15,
            });
            g.rect(x + 2, y + 2, ts - 4, ts - 4).stroke({ width: 1, color: 0x34d399, alpha: 0.8 });
          }
        }
      }

      const h = this.overlay.hoverGrid;
      if (h && engine.map.isInBounds(h.col, h.row)) {
        const ok = engine.canDeploy(def.id, h.col, h.row).ok;
        const x = this.offsetX + h.col * ts;
        const y = this.offsetY + h.row * ts;
        g.rect(x + 1, y + 1, ts - 2, ts - 2).stroke({
          width: 2,
          color: ok ? 0x3ee8ff : 0xf43f5e,
        });
      }
    }

    if (this.overlay.pendingDeploy) {
      const pd = this.overlay.pendingDeploy;
      const def = getOperatorDef(pd.defId);
      const rangeTiles = GridMap.getAttackTiles(pd.col, pd.row, pd.facing, def.range);
      for (const t of rangeTiles) {
        if (!engine.map.isInBounds(t.col, t.row)) continue;
        const x = this.offsetX + t.col * ts;
        const y = this.offsetY + t.row * ts;
        g.rect(x + 1, y + 1, ts - 2, ts - 2).fill({ color: 0x3ee8ff, alpha: 0.24 });
        g.rect(x + 1, y + 1, ts - 2, ts - 2).stroke({ width: 1, color: 0x3ee8ff, alpha: 0.85 });
      }

      const cx = this.offsetX + (pd.col + 0.5) * ts;
      const cy = this.offsetY + (pd.row + 0.5) * ts;
      const opColor = parseInt(def.color.replace('#', ''), 16);
      g.circle(cx, cy, ts * 0.42).fill({ color: opColor, alpha: 0.82 });
      g.circle(cx, cy, ts * 0.42).stroke({ width: 2, color: 0xffffff });

      const dirVecs: Record<Direction, { dx: number; dy: number }> = {
        up: { dx: 0, dy: -1 },
        right: { dx: 1, dy: 0 },
        down: { dx: 0, dy: 1 },
        left: { dx: -1, dy: 0 },
      };
      for (const dir of ['up', 'right', 'down', 'left'] as Direction[]) {
        const v = dirVecs[dir];
        const ax = cx + v.dx * ts * 0.85;
        const ay = cy + v.dy * ts * 0.85;
        const active = pd.facing === dir;
        g.circle(ax, ay, active ? 6 : 4).fill({
          color: active ? 0x3ee8ff : 0x1e293b,
          alpha: 0.95,
        });
        g.circle(ax, ay, active ? 6 : 4).stroke({
          width: 1.5,
          color: active ? 0xffffff : 0x64748b,
        });
      }
    }

    if (this.overlay.inspectedOperatorUid) {
      const op = engine.operators.find((o) => o.uid === this.overlay.inspectedOperatorUid);
      if (op) {
        const rangeTiles = engine.getOperatorAttackTiles(op);
        for (const t of rangeTiles) {
          if (!engine.map.isInBounds(t.col, t.row)) continue;
          const x = this.offsetX + t.col * ts;
          const y = this.offsetY + t.row * ts;
          g.rect(x + 1, y + 1, ts - 2, ts - 2).fill({ color: 0xfbbf24, alpha: 0.16 });
          g.rect(x + 1, y + 1, ts - 2, ts - 2).stroke({ width: 1, color: 0xfbbf24, alpha: 0.65 });
        }
      }
    }
  }

  private drawEntities(engine: GameEngine): void {
    const bg = this.entityBackGraphics;
    const fg = this.entityFrontGraphics;
    bg.clear();
    fg.clear();

    const ts = this.tileSize;
    const bounce = Math.round(this.beatPulse * 2);

    // Sync operator pixel sprites
    const activeOpUids = new Set<string>();
    for (const op of engine.operators) {
      activeOpUids.add(op.uid);
      this.drawOperator(bg, fg, op, engine, ts, bounce);
    }
    for (const [uid, sp] of this.operatorSprites.entries()) {
      if (!activeOpUids.has(uid)) {
        this.spriteContainer.removeChild(sp);
        sp.destroy();
        this.operatorSprites.delete(uid);
      }
    }

    // Sync enemy pixel sprites
    const activeEnemyUids = new Set<string>();
    for (const enemy of engine.enemies) {
      activeEnemyUids.add(enemy.uid);
      const def = getEnemyDef(enemy.defId);
      const isFlying = def.traits.includes('flying');
      const isStealth = def.traits.includes('stealth') && !enemy.blockedByOperatorUid && enemy.revealedBeats <= 0;
      const isBoss = def.traits.includes('boss');

      const px = Math.round(this.offsetX + enemy.x * ts);
      const bob = isFlying ? Math.round(Math.sin(this.animTime * 6 + enemy.x) * 2) : bounce;
      const py = Math.round(this.offsetY + enemy.y * ts) - (isFlying ? 8 : 0);
      const spriteSize = Math.round(ts * (isBoss ? 1.18 : def.radius * 2.8));

      // Ground shadow
      bg.ellipse(px, py + spriteSize * 0.38 + (isFlying ? 8 : 0), spriteSize * 0.36, 3).fill({
        color: 0x000000,
        alpha: isFlying ? 0.28 : 0.5,
      });

      if (def.traits.includes('aura_haste')) {
        bg.circle(px, py, ts * 1.15).stroke({ width: 1, color: 0xfacc15, alpha: 0.25 + this.beatPulse * 0.22 });
      }
      if (isBoss) {
        bg.circle(px, py - bob, spriteSize * 0.56).stroke({
          width: 2,
          color: enemy.phase === 2 ? 0xf43f5e : 0xfbbf24,
          alpha: 0.65 + this.beatPulse * 0.35,
        });
      }

      let sp = this.enemySprites.get(enemy.uid);
      if (!sp) {
        const tex = getEnemyTexture(enemy.defId);
        if (tex) {
          sp = new Sprite(tex);
          sp.anchor.set(0.5);
          this.spriteContainer.addChild(sp);
          this.enemySprites.set(enemy.uid, sp);
        }
      }
      if (sp) {
        sp.width = spriteSize;
        sp.height = spriteSize;
        sp.position.set(px, py - bob);
        sp.alpha = isStealth ? 0.32 : 1;
        sp.tint = enemy.hitFlash > 0.12 ? 0xffffff : enemy.freezeBeats > 0 ? 0x67e8f9 : 0xffffff;
        if (enemy.hitFlash > 0.15) {
          fg.circle(px, py - bob, spriteSize * 0.42).fill({ color: 0xffffff, alpha: 0.5 });
        }
      }

      // Status pips
      if (enemy.poisonBeats > 0) {
        fg.circle(px + Math.floor(spriteSize * 0.32), py - Math.floor(spriteSize * 0.35) - bob, 2.5).fill(0xa3e635);
      }
      if (enemy.slowBeats > 0) {
        fg.circle(px - Math.floor(spriteSize * 0.32), py - Math.floor(spriteSize * 0.35) - bob, 2.5).fill(0x38bdf8);
      }

      // HP + Shield bar
      const barW = Math.max(isBoss ? 36 : 18, Math.round(spriteSize * 0.85));
      const hpRatio = Math.max(0, enemy.hp / enemy.maxHp);
      const bx = px - Math.floor(barW / 2);
      const by = py - Math.floor(spriteSize * 0.5) - 5 - bob;
      fg.rect(bx, by, barW, isBoss ? 4 : 3).fill(0x090d16);
      fg.rect(bx, by, Math.round(barW * hpRatio), isBoss ? 4 : 3).fill(isBoss ? 0xf43f5e : 0xef4444);
      if (enemy.shield > 0) {
        const shRatio = Math.min(1, enemy.shield / enemy.maxHp);
        fg.rect(bx, by - 2, Math.round(barW * shRatio), 2).fill(0x60a5fa);
      }
    }

    for (const [uid, sp] of this.enemySprites.entries()) {
      if (!activeEnemyUids.has(uid)) {
        this.spriteContainer.removeChild(sp);
        sp.destroy();
        this.enemySprites.delete(uid);
      }
    }
  }

  private drawOperator(
    bg: Graphics,
    fg: Graphics,
    op: OperatorInstance,
    engine: GameEngine,
    ts: number,
    bounce: number,
  ): void {
    const def = getOperatorDef(op.defId);
    const cx = Math.round(this.offsetX + (op.col + 0.5) * ts);
    const cy = Math.round(this.offsetY + (op.row + 0.5) * ts);
    const firedRecently = engine.clock.elapsedSeconds - op.lastFiredTime < 0.14;
    const skillOn = op.skillActiveRemainingBeats > 0;
    const skillReady = op.sp >= op.maxSp && !skillOn;
    const opBounce = firedRecently ? 3 : Math.round(bounce * 0.5);
    const spriteSize = Math.round(ts * 0.92);
    const color = parseInt(def.color.replace('#', ''), 16);

    // Aura / selection / skill rings behind sprite
    if (skillOn) {
      bg.circle(cx, cy, ts * 0.48).fill({ color: 0x3ee8ff, alpha: 0.24 + this.beatPulse * 0.2 });
      bg.circle(cx, cy, ts * 0.48).stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.95 });
    } else if (skillReady) {
      bg.circle(cx, cy, ts * 0.44 + Math.round(this.beatPulse * 2)).stroke({
        width: 1.5,
        color: 0xfbbf24,
        alpha: 0.78 + this.beatPulse * 0.22,
      });
    } else if (firedRecently) {
      bg.circle(cx, cy, ts * 0.42).fill({ color, alpha: 0.3 });
    }

    if (this.overlay.inspectedOperatorUid === op.uid) {
      bg.rect(cx - ts / 2 + 1, cy - ts / 2 + 1, ts - 2, ts - 2).stroke({ width: 2, color: 0xfbbf24 });
    }

    bg.ellipse(cx, cy + spriteSize * 0.36, spriteSize * 0.34, 3).fill({ color: 0x000000, alpha: 0.55 });

    let sp = this.operatorSprites.get(op.uid);
    if (!sp) {
      const tex = getOperatorTexture(op.defId);
      if (tex) {
        sp = new Sprite(tex);
        sp.anchor.set(0.5);
        this.spriteContainer.addChild(sp);
        this.operatorSprites.set(op.uid, sp);
      }
    }
    if (sp) {
      sp.width = spriteSize;
      sp.height = spriteSize;
      sp.scale.x = Math.abs(sp.scale.x) * (op.facing === 'left' ? -1 : 1);
      sp.position.set(cx, cy - 2 - opBounce);
    }

    if (op.shield > 0) {
      fg.circle(cx, cy - opBounce, ts * 0.44).stroke({ width: 1.5, color: 0x60a5fa, alpha: 0.85 });
    }

    // Facing chevron
    const dirOffsets: Record<Direction, { dx: number; dy: number }> = {
      up: { dx: 0, dy: -Math.round(ts * 0.42) },
      right: { dx: Math.round(ts * 0.42), dy: 0 },
      down: { dx: 0, dy: Math.round(ts * 0.42) },
      left: { dx: -Math.round(ts * 0.42), dy: 0 },
    };
    const d = dirOffsets[op.facing];
    fg.rect(cx + d.dx - 2, cy + d.dy - 2, 4, 4).fill(0x3ee8ff);

    // HP & SP bars
    const barW = ts - 6;
    const bx = cx - Math.floor(barW / 2);
    const by = cy + Math.floor(ts * 0.36);
    fg.rect(bx, by, barW, 3).fill(0x090d16);
    fg.rect(bx, by, Math.round(barW * Math.max(0, op.hp / op.maxHp)), 3).fill(0x34d399);

    const spRatio = skillOn ? 1 : Math.min(1, op.sp / Math.max(1, op.maxSp));
    fg.rect(bx, by + 3, barW, 2).fill(0x090d16);
    fg.rect(bx, by + 3, Math.round(barW * spRatio), 2).fill(
      skillOn ? 0x3ee8ff : skillReady ? 0xfbbf24 : 0x818cf8,
    );
  }

  private drawVfx(dtSeconds: number): void {
    const g = this.vfxGraphics;
    const pg = this.particleGraphics;
    g.clear();
    pg.clear();
    const ts = this.tileSize;

    for (let i = this.activeVfx.length - 1; i >= 0; i--) {
      const fx = this.activeVfx[i];
      fx.life -= dtSeconds;
      if (fx.life <= 0) {
        this.activeVfx.splice(i, 1);
        continue;
      }

      const alpha = fx.life / fx.maxLife;
      const fx1 = this.offsetX + fx.fromX * ts;
      const fy1 = this.offsetY + fx.fromY * ts;
      const fx2 = this.offsetX + fx.toX * ts;
      const fy2 = this.offsetY + fx.toY * ts;

      if (fx.kind === 'lightning') {
        const pts = [{ x: fx1, y: fy1 }];
        if (fx.extraPoints && fx.extraPoints.length > 0) {
          for (const p of fx.extraPoints) {
            pts.push({ x: this.offsetX + p.x * ts, y: this.offsetY + p.y * ts });
          }
        } else {
          pts.push({ x: fx2, y: fy2 });
        }
        for (let p = 0; p < pts.length - 1; p++) {
          const a = pts[p];
          const b = pts[p + 1];
          const mx = (a.x + b.x) / 2 + (Math.random() - 0.5) * 10;
          const my = (a.y + b.y) / 2 + (Math.random() - 0.5) * 10;
          g.moveTo(a.x, a.y).lineTo(mx, my).lineTo(b.x, b.y).stroke({ width: 3, color: fx.color, alpha: alpha * 0.72 });
          g.moveTo(a.x, a.y).lineTo(mx, my).lineTo(b.x, b.y).stroke({ width: 1, color: 0xffffff, alpha });
        }
      } else if (fx.kind === 'laser') {
        g.moveTo(fx1, fy1).lineTo(fx2, fy2).stroke({ width: 6, color: fx.color, alpha: alpha * 0.45 });
        g.moveTo(fx1, fy1).lineTo(fx2, fy2).stroke({ width: 2, color: 0xffffff, alpha });
        g.circle(fx2, fy2, 4.5).fill({ color: fx.color, alpha });
      } else if (fx.kind === 'mortar') {
        const rad = (fx.radius ?? 1.3) * ts * (1 - alpha * 0.55);
        g.circle(fx2, fy2, rad).fill({ color: fx.color, alpha: alpha * 0.28 });
        g.circle(fx2, fy2, rad).stroke({ width: 2, color: 0xfef08a, alpha });
      } else if (fx.kind === 'gravity') {
        const rad = (fx.radius ?? 1.5) * ts * alpha;
        g.circle(fx2, fy2, rad).stroke({ width: 2, color: fx.color, alpha });
        g.circle(fx2, fy2, rad * 0.55).stroke({ width: 1.5, color: 0xddd6fe, alpha });
      } else if (fx.kind === 'poison') {
        const rad = (fx.radius ?? 1.4) * ts * (0.7 + (1 - alpha) * 0.3);
        g.circle(fx2, fy2, rad).fill({ color: fx.color, alpha: alpha * 0.24 });
        g.circle(fx2, fy2, rad).stroke({ width: 1.5, color: 0xd9f99d, alpha: alpha * 0.8 });
      } else if (fx.kind === 'ice') {
        const rad = (fx.radius ? fx.radius * ts : 10) * (1 - alpha * 0.3);
        g.moveTo(fx1, fy1).lineTo(fx2, fy2).stroke({ width: 2, color: 0x67e8f9, alpha });
        g.circle(fx2, fy2, rad).stroke({ width: 1.5, color: 0xcffafe, alpha });
      } else if (fx.kind === 'heal') {
        g.moveTo(fx1, fy1).lineTo(fx2, fy2).stroke({ width: 2, color: 0x34d399, alpha: alpha * 0.7 });
        g.rect(fx2 - 4, fy2 - 1, 8, 2).fill({ color: 0xa7f3d0, alpha });
        g.rect(fx2 - 1, fy2 - 4, 2, 8).fill({ color: 0xa7f3d0, alpha });
      } else if (fx.kind === 'arrow') {
        const t = 1 - alpha;
        const px = fx1 + (fx2 - fx1) * t;
        const py = fy1 + (fy2 - fy1) * t;
        g.moveTo(fx1, fy1).lineTo(px, py).stroke({ width: 2, color: fx.color, alpha: alpha * 0.85 });
        g.circle(px, py, 2.5).fill({ color: 0xffffff, alpha });
      } else if (fx.kind === 'slam') {
        const r = (1 - alpha) * ts * (fx.radius ?? 1.1) + 4;
        g.circle(fx1, fy1, r).stroke({ width: 2.5, color: fx.color, alpha });
      } else {
        g.moveTo(fx1, fy1).lineTo(fx2, fy2).stroke({ width: 3, color: fx.color, alpha });
        g.circle(fx2, fy2, 4 * alpha).fill({ color: 0xffffff, alpha });
      }
    }

    // Update & render pixel particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dtSeconds;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dtSeconds;
      p.x += p.vx * dtSeconds;
      p.y += p.vy * dtSeconds;
      const alpha = Math.max(0, p.life / p.maxLife);
      pg.rect(Math.round(p.x), Math.round(p.y), p.size, p.size).fill({ color: p.color, alpha });
    }

    // Floating labels
    for (let i = this.floatingLabels.length - 1; i >= 0; i--) {
      const lbl = this.floatingLabels[i];
      lbl.life -= dtSeconds;
      if (lbl.life <= 0) {
        this.textLayer.removeChild(lbl.textObj);
        lbl.textObj.destroy();
        this.floatingLabels.splice(i, 1);
        continue;
      }
      lbl.y += lbl.vy * dtSeconds;
      lbl.textObj.position.set(Math.round(lbl.x), Math.round(lbl.y));
      lbl.textObj.alpha = Math.min(1, (lbl.life / lbl.maxLife) * 1.4);
    }
  }

  destroy(): void {
    this.clearVfx();
    if (this.initialized) {
      this.app.destroy(true);
      this.initialized = false;
    }
  }
}
