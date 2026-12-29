import type { AudioEngine } from '../audio/audioEngine';
import type { BattleModifiers, GameEngine } from '../game/engine';
import type { GameRenderer } from '../render/renderer';
import type { BattleResult, Direction, StageDef } from '../types/game';
import type { GameEvents } from '../core/eventBus';
import { CLASS_LABELS, getOperatorDef } from '../data/operators';
import { getOperatorDataUrl } from '../render/pixelSprites';
import { SCALE_LABELS } from '../core/scales';

export interface BattleViewCallbacks {
  onExitToHub: () => void;
  onBattleComplete: (result: BattleResult, squadIds: string[]) => void;
  onNextStage?: (nextStageId: string) => void;
  nextStageId?: string | null;
}

export class BattleView {
  private container: HTMLElement;
  private engine: GameEngine;
  private audio: AudioEngine;
  private renderer: GameRenderer;
  private callbacks: BattleViewCallbacks;

  private currentStage!: StageDef;
  private currentSquad: string[] = [];
  private currentModifiers: BattleModifiers = {};

  private unsubs: Array<() => void> = [];
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private canvasListeners: Array<{ type: string; fn: EventListener }> = [];
  private toastTimer: number | null = null;
  private cutinTimer: number | null = null;
  private speed = 1;

  // DOM refs
  private dpEl!: HTMLElement;
  private deployEl!: HTMLElement;
  private livesEl!: HTMLElement;
  private enemiesEl!: HTMLElement;
  private bpmEl!: HTMLElement;
  private scaleEl!: HTMLElement;
  private deckEl!: HTMLElement;
  private hintEl!: HTMLElement;
  private cutinEl!: HTMLElement;
  private beatCursorEl!: HTMLElement;
  private inspectorEl!: HTMLElement;
  private modalOverlay!: HTMLElement;
  private modalCard!: HTMLElement;
  private seqCells: HTMLElement[] = [];

  constructor(
    container: HTMLElement,
    engine: GameEngine,
    audio: AudioEngine,
    renderer: GameRenderer,
    callbacks: BattleViewCallbacks,
  ) {
    this.container = container;
    this.engine = engine;
    this.audio = audio;
    this.renderer = renderer;
    this.callbacks = callbacks;
  }

  mount(stage: StageDef, squadIds: string[], modifiers: BattleModifiers = {}): void {
    this.unmount();
    this.currentStage = stage;
    this.currentSquad = [...squadIds];
    this.currentModifiers = modifiers;
    this.speed = 1;

    this.renderer.clearVfx();
    this.renderer.overlay.selectedCardDefId = null;
    this.renderer.overlay.pendingDeploy = null;
    this.renderer.overlay.inspectedOperatorUid = null;

    this.engine.loadStage(stage, squadIds, modifiers);
    this.engine.setSpeed(1);

    const risk = this.engine.getRiskLevel();
    const relicCount = modifiers.relics?.length ?? 0;

    this.container.innerHTML = `
      <div class="hud-top">
        <div class="hud-group">
          <button class="btn" id="btn-back-hub">◀ 返回</button>
          <div class="hud-pill" id="hud-stage">${stage.name}</div>
          <div class="hud-pill dp">DP <span id="hud-dp">${this.engine.dp}</span></div>
          <div class="hud-pill">部署 <span id="hud-deploy">0/${this.engine.deployLimit}</span></div>
          <div class="hud-pill lives">♥ <span id="hud-lives">${this.engine.lives}</span></div>
        </div>
        <div class="hud-group">
          <div class="hud-pill bpm">♪ <span id="hud-bpm">${this.engine.clock.bpm}</span> BPM · <span id="hud-scale">${SCALE_LABELS[this.engine.currentScale].name}</span></div>
          <div class="hud-pill">击杀 <span id="hud-enemies">0/${this.engine.totalEnemies}</span></div>
          ${risk > 0 ? `<div class="hud-pill risk">合约风险 Lv.${risk}</div>` : ''}
          ${relicCount > 0 ? `<div class="hud-pill relic">藏品 ×${relicCount}</div>` : ''}
        </div>
        <div class="hud-group">
          <button class="btn" id="btn-speed">1x</button>
          <button class="btn" id="btn-pause">暂停</button>
          <button class="btn" id="btn-mute">${this.audio.isMuted ? '🔇 静音' : '🔊 声音'}</button>
          <button class="btn" id="btn-restart">重开</button>
        </div>
      </div>

      <div class="deploy-hint" id="deploy-hint" style="display:none;"></div>
      <div class="skill-cutin" id="skill-cutin" style="display:none;"></div>
      <div class="inspector-panel" id="inspector-panel" style="display:none;"></div>

      <div class="hud-bottom">
        <div class="beat-guide-bar" title="光点重合中心线时释放技能可触发 PERFECT +20%！">
          <div class="beat-guide-center"></div>
          <div class="beat-guide-cursor" id="beat-cursor"></div>
        </div>
        <div class="operator-deck" id="operator-deck"></div>
        <div class="sequencer-strip" id="seq-strip">
          ${Array.from({ length: 16 }, (_, i) => `<div class="seq-cell ${i % 4 === 0 ? 'quarter' : ''}" data-step="${i}"></div>`).join('')}
        </div>
      </div>

      <div class="overlay-banner" id="modal-overlay" style="display:none;">
        <div class="overlay-card" id="modal-card"></div>
      </div>
    `;

    this.dpEl = document.getElementById('hud-dp')!;
    this.deployEl = document.getElementById('hud-deploy')!;
    this.livesEl = document.getElementById('hud-lives')!;
    this.enemiesEl = document.getElementById('hud-enemies')!;
    this.bpmEl = document.getElementById('hud-bpm')!;
    this.scaleEl = document.getElementById('hud-scale')!;
    this.deckEl = document.getElementById('operator-deck')!;
    this.hintEl = document.getElementById('deploy-hint')!;
    this.cutinEl = document.getElementById('skill-cutin')!;
    this.beatCursorEl = document.getElementById('beat-cursor')!;
    this.inspectorEl = document.getElementById('inspector-panel')!;
    this.modalOverlay = document.getElementById('modal-overlay')!;
    this.modalCard = document.getElementById('modal-card')!;
    this.seqCells = Array.from(document.querySelectorAll<HTMLElement>('.seq-cell'));

    this.bindControls();
    this.bindCanvasEvents();
    this.bindEngineEvents();
    this.renderDeck();
    this.renderSequencerPips();
  }

  tickHud(): void {
    if (!this.dpEl) return;
    this.dpEl.textContent = String(this.engine.dp);
    this.deployEl.textContent = `${this.engine.operators.length}/${this.engine.deployLimit}`;
    this.livesEl.textContent = String(this.engine.lives);
    this.enemiesEl.textContent = this.currentStage.isEndless
      ? `第${this.engine.endlessWave}波 · ${this.engine.kills}杀`
      : `${this.engine.kills}/${this.engine.totalEnemies}`;

    // Smooth beat timing cursor (converges to 50% on every quarter beat!)
    if (this.beatCursorEl) {
      const dist = this.engine.clock.getDistanceToBeat(); // 0 at beat, 0.5 mid-beat
      const spread = dist * 95; // % offset from center
      this.beatCursorEl.style.left = `${50 - spread}%`;
      this.beatCursorEl.style.right = `${50 - spread}%`;
      this.beatCursorEl.classList.toggle('perfect-zone', dist <= 0.22);
    }
  }

  private setHint(msg: string | null, autoHideMs?: number, showCancel = false): void {
    if (this.toastTimer) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (!msg) {
      this.hintEl.style.display = 'none';
    } else {
      this.hintEl.style.display = 'flex';
      this.hintEl.innerHTML = showCancel
        ? `<span>${msg}</span><button class="btn danger" id="btn-cancel-deploy" style="padding:2px 6px;font-size:10px;">✕ 取消</button>`
        : `<span>${msg}</span>`;
      if (showCancel) {
        document.getElementById('btn-cancel-deploy')?.addEventListener('click', () => {
          this.renderer.overlay.selectedCardDefId = null;
          this.renderer.overlay.pendingDeploy = null;
          this.setHint(null);
          this.renderDeck();
        });
      }
      if (autoHideMs) {
        this.toastTimer = window.setTimeout(() => {
          this.hintEl.style.display = 'none';
        }, autoHideMs);
      }
    }
  }

  private showSkillCutin(opId: string, skillName: string, isPerfect: boolean): void {
    if (this.cutinTimer) {
      window.clearTimeout(this.cutinTimer);
      this.cutinTimer = null;
    }
    const def = getOperatorDef(opId);
    const spriteUrl = getOperatorDataUrl(opId);
    this.cutinEl.style.display = 'flex';
    this.cutinEl.className = `skill-cutin ${isPerfect ? 'perfect' : ''}`;
    this.cutinEl.innerHTML = `
      ${spriteUrl ? `<img class="pixel-img" src="${spriteUrl}" alt="${def.name}" style="width:36px;height:36px;" />` : ''}
      <div>
        <div style="font-size:11px;color:${def.accentColor}">${def.name} · ${isPerfect ? '★ PERFECT ON-BEAT +20%' : 'SKILL ACTIVATED'}</div>
        <div style="font-size:15px;font-weight:800;color:#fff">${skillName}</div>
      </div>
    `;
    this.cutinTimer = window.setTimeout(() => {
      this.cutinEl.style.display = 'none';
    }, 1450);
  }

  private renderSequencerPips(): void {
    for (let step = 0; step < 16; step++) {
      const cell = this.seqCells[step];
      if (!cell) continue;
      const pips: string[] = [];
      for (const op of this.engine.operators) {
        const def = getOperatorDef(op.defId);
        const interval = Math.max(1, def.attackStepInterval);
        if (((step - op.stepOffset) % interval + interval) % interval === 0) {
          pips.push(`<span class="seq-pip" style="background:${def.color}"></span>`);
        }
      }
      cell.innerHTML = pips.join('');
    }
  }

  private renderDeck(): void {
    this.deckEl.innerHTML = this.engine.squadIds
      .map((id) => {
        const def = getOperatorDef(id);
        const cls = CLASS_LABELS[def.opClass];
        const deployed = this.engine.isOperatorDeployed(id);
        const cd = this.engine.getRedeployCooldown(id);
        const canAfford = this.engine.dp >= def.cost && this.engine.operators.length < this.engine.deployLimit;
        const disabled = deployed || cd > 0 || !canAfford;
        const selected = this.renderer.overlay.selectedCardDefId === id;
        const spriteUrl = getOperatorDataUrl(id);

        return `
          <div class="op-card ${selected ? 'selected' : ''} ${disabled ? 'disabled' : ''}" data-op-id="${id}">
            <div class="op-card-top">
              <span style="color:${cls.color}">${cls.icon}</span>
              <span class="op-cost">${def.cost}</span>
            </div>
            <div class="op-card-mid">
              ${spriteUrl ? `<img class="pixel-img op-card-sprite" src="${spriteUrl}" alt="${def.name}" />` : ''}
              <div>
                <div class="op-name">${def.name}</div>
                <div class="op-meta">${def.placement === 'melee' ? '地面·阻' + def.blockCount : def.placement === 'both' ? '全地形' : '高台'}</div>
              </div>
            </div>
            <div class="op-bar" style="background:${def.color}"></div>
            ${deployed ? '<div class="op-cd-overlay">已部署</div>' : ''}
            ${!deployed && cd > 0 ? `<div class="op-cd-overlay">冷却 ${Math.ceil(cd)}拍</div>` : ''}
          </div>
        `;
      })
      .join('');

    this.deckEl.querySelectorAll<HTMLElement>('.op-card').forEach((card) => {
      card.addEventListener('click', () => {
        const opId = card.dataset.opId!;
        if (this.engine.isOperatorDeployed(opId) || this.engine.getRedeployCooldown(opId) > 0) return;
        const def = getOperatorDef(opId);
        if (this.engine.dp < def.cost) return;

        if (this.renderer.overlay.selectedCardDefId === opId) {
          this.renderer.overlay.selectedCardDefId = null;
          this.renderer.overlay.pendingDeploy = null;
          this.setHint(null);
        } else {
          this.renderer.overlay.selectedCardDefId = opId;
          this.renderer.overlay.pendingDeploy = null;
          this.renderer.overlay.inspectedOperatorUid = null;
          this.inspectorEl.style.display = 'none';
          this.setHint(`已选中【${def.name}】— 点击高亮地块部署`, undefined, true);
        }
        this.renderDeck();
      });
    });
  }

  private renderInspector(): void {
    const uid = this.renderer.overlay.inspectedOperatorUid;
    const op = this.engine.operators.find((o) => o.uid === uid);
    if (!op) {
      this.inspectorEl.style.display = 'none';
      return;
    }
    const def = getOperatorDef(op.defId);
    const skill = this.engine.getActiveSkill(op);
    const refund = Math.ceil(def.cost * 0.5);
    const skillReady = op.sp >= op.maxSp && op.skillActiveRemainingBeats <= 0 && !op.skillQueued;
    const skillOn = op.skillActiveRemainingBeats > 0;
    const spriteUrl = getOperatorDataUrl(op.defId);

    this.inspectorEl.style.display = 'flex';
    this.inspectorEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;">
        ${spriteUrl ? `<img class="pixel-img" src="${spriteUrl}" style="width:32px;height:32px;background:#091022;border-radius:4px;padding:2px;" />` : ''}
        <div style="flex:1;">
          <h3 style="margin:0;"><span>${def.name} ${op.elite > 0 ? '★E1' : ''}</span></h3>
          <div style="font-size:10px;color:#8ba0c6">Lv.${op.level} · ${def.codename}</div>
        </div>
      </div>
      <div class="inspector-stats">
        <div>HP: ${Math.ceil(op.hp)}/${op.maxHp}</div>
        <div>ATK: ${op.atk}</div>
        <div>SP: ${Math.floor(op.sp)}/${op.maxSp}</div>
        <div>阻挡: ${op.blockedEnemyIds.length}/${op.blockCount}</div>
      </div>
      <div style="font-size:11px;color:#93c5fd;background:#0a1326;padding:6px;border-radius:4px;">
        <b>✦ ${skill.name}</b><br/>${skill.description}
      </div>
      <button class="btn ${skillReady ? 'primary' : ''}" id="btn-skill" ${!skillReady ? 'disabled' : ''}>
        ${skillOn ? `技能激活中 (${op.skillActiveRemainingBeats}拍)` : skillReady ? '⚡ 卡拍释放技能 (Space)' : `SP 充能中 ${Math.floor(op.sp)}/${op.maxSp}`}
      </button>
      <div class="inspector-row">
        <span>自动释放技能</span>
        <button class="btn" id="btn-auto-skill">${op.autoSkill ? '开启' : '关闭'}</button>
      </div>
      <div class="inspector-row">
        <span>编曲拍点偏移: <b>#${op.stepOffset + 1}</b></span>
        <div>
          <button class="btn" id="btn-step-prev">◀</button>
          <button class="btn" id="btn-step-next">▶</button>
        </div>
      </div>
      <div class="inspector-row">
        <button class="btn danger" id="btn-retreat" style="width:100%">撤退 (+${refund} DP)</button>
      </div>
    `;

    document.getElementById('btn-skill')?.addEventListener('click', () => {
      this.engine.triggerOperatorSkill(op.uid);
      this.renderInspector();
    });
    document.getElementById('btn-auto-skill')?.addEventListener('click', () => {
      this.engine.toggleOperatorAutoSkill(op.uid);
      this.renderInspector();
    });
    document.getElementById('btn-step-prev')!.addEventListener('click', () => {
      this.engine.setOperatorStepOffset(op.uid, op.stepOffset - 1);
      this.renderSequencerPips();
      this.renderInspector();
    });
    document.getElementById('btn-step-next')!.addEventListener('click', () => {
      this.engine.setOperatorStepOffset(op.uid, op.stepOffset + 1);
      this.renderSequencerPips();
      this.renderInspector();
    });
    document.getElementById('btn-retreat')!.addEventListener('click', () => {
      this.engine.retreatOperator(op.uid);
      this.renderer.overlay.inspectedOperatorUid = null;
      this.inspectorEl.style.display = 'none';
      this.renderSequencerPips();
      this.renderDeck();
    });
  }

  private bindControls(): void {
    document.getElementById('btn-back-hub')!.addEventListener('click', () => {
      this.engine.setPaused(true);
      this.callbacks.onExitToHub();
    });

    document.getElementById('btn-speed')!.addEventListener('click', (e) => {
      this.speed = this.speed === 1 ? 2 : 1;
      this.engine.setSpeed(this.speed);
      (e.currentTarget as HTMLButtonElement).textContent = `${this.speed}x`;
    });

    document.getElementById('btn-pause')!.addEventListener('click', (e) => {
      const next = this.engine.state !== 'paused';
      this.engine.setPaused(next);
      (e.currentTarget as HTMLButtonElement).textContent = next ? '继续' : '暂停';
    });

    document.getElementById('btn-mute')!.addEventListener('click', (e) => {
      this.audio.setMuted(!this.audio.isMuted);
      (e.currentTarget as HTMLButtonElement).textContent = this.audio.isMuted ? '🔇 静音' : '🔊 声音';
    });

    document.getElementById('btn-restart')!.addEventListener('click', () => {
      this.mount(this.currentStage, this.currentSquad, this.currentModifiers);
    });

    this.keydownHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.renderer.overlay.selectedCardDefId = null;
        this.renderer.overlay.pendingDeploy = null;
        this.renderer.overlay.inspectedOperatorUid = null;
        this.inspectorEl.style.display = 'none';
        this.setHint(null);
        this.renderDeck();
      } else if (e.code === 'Space' && this.renderer.overlay.inspectedOperatorUid) {
        e.preventDefault();
        this.engine.triggerOperatorSkill(this.renderer.overlay.inspectedOperatorUid);
        this.renderInspector();
      }
    };
    window.addEventListener('keydown', this.keydownHandler);
  }

  private bindCanvasEvents(): void {
    const canvas = this.renderer.app.canvas;
    let pointerDownOnPending = false;

    const add = (type: string, fn: EventListener) => {
      canvas.addEventListener(type, fn);
      this.canvasListeners.push({ type, fn });
    };

    add('pointermove', (ev) => {
      const e = ev as PointerEvent;
      this.renderer.overlay.hoverGrid = this.renderer.clientToGrid(e.clientX, e.clientY);
      if (this.renderer.overlay.pendingDeploy) {
        const pd = this.renderer.overlay.pendingDeploy;
        const dir = this.renderer.getDirectionFromTileToClient(pd.col, pd.row, e.clientX, e.clientY);
        if (dir) pd.facing = dir;
      }
    });

    add('pointerdown', (ev) => {
      const e = ev as PointerEvent;
      if (e.button === 2) {
        this.renderer.overlay.selectedCardDefId = null;
        this.renderer.overlay.pendingDeploy = null;
        this.setHint(null);
        this.renderDeck();
        return;
      }

      const grid = this.renderer.clientToGrid(e.clientX, e.clientY);
      if (!grid) return;

      if (this.renderer.overlay.pendingDeploy) {
        const pd = this.renderer.overlay.pendingDeploy;
        const dir = this.renderer.getDirectionFromTileToClient(pd.col, pd.row, e.clientX, e.clientY);
        const facing: Direction = dir ?? pd.facing;
        const deployed = this.engine.deployOperator(pd.defId, pd.col, pd.row, facing);
        this.renderer.overlay.pendingDeploy = null;
        this.renderer.overlay.selectedCardDefId = null;
        this.setHint(null);
        if (deployed) {
          this.audio.playDeploy();
          this.renderer.spawnParticles(pd.col + 0.5, pd.row + 0.5, getOperatorDef(pd.defId).color, 10, 44, 30);
          this.renderSequencerPips();
        }
        this.renderDeck();
        return;
      }

      if (this.renderer.overlay.selectedCardDefId) {
        const defId = this.renderer.overlay.selectedCardDefId;
        const check = this.engine.canDeploy(defId, grid.col, grid.row);
        if (check.ok) {
          this.renderer.overlay.pendingDeploy = { defId, col: grid.col, row: grid.row, facing: 'right' };
          pointerDownOnPending = true;
          this.setHint('拖动选择朝向并松开（或点方向确认）', undefined, true);
        } else if (check.reason) {
          this.setHint(`无法部署：${check.reason}`, 1800);
        }
        return;
      }

      const existing = this.engine.getOperatorAt(grid.col, grid.row);
      if (existing) {
        this.renderer.overlay.inspectedOperatorUid = existing.uid;
        this.renderInspector();
      } else {
        this.renderer.overlay.inspectedOperatorUid = null;
        this.inspectorEl.style.display = 'none';
      }
    });

    add('pointerup', (ev) => {
      const e = ev as PointerEvent;
      if (!pointerDownOnPending || !this.renderer.overlay.pendingDeploy) return;
      pointerDownOnPending = false;
      const pd = this.renderer.overlay.pendingDeploy;
      const dir = this.renderer.getDirectionFromTileToClient(pd.col, pd.row, e.clientX, e.clientY);
      if (dir) {
        const deployed = this.engine.deployOperator(pd.defId, pd.col, pd.row, dir);
        this.renderer.overlay.pendingDeploy = null;
        this.renderer.overlay.selectedCardDefId = null;
        this.setHint(null);
        if (deployed) {
          this.audio.playDeploy();
          this.renderer.spawnParticles(pd.col + 0.5, pd.row + 0.5, getOperatorDef(pd.defId).color, 10, 44, 30);
          this.renderSequencerPips();
        }
        this.renderDeck();
      }
    });

    add('contextmenu', (e) => e.preventDefault());
  }

  private bindEngineEvents(): void {
    const on = <K extends keyof GameEvents>(
      ev: K,
      fn: (payload: GameEvents[K]) => void,
    ) => {
      this.unsubs.push(this.engine.bus.on(ev, fn));
    };

    on('beat:step', (tick) => {
      this.audio.setIntensity(Math.min(1, this.engine.enemies.length / 8));
      this.audio.onBeatStep(tick.step, tick.bar, this.engine.rootNote, this.engine.currentScale);
      this.renderer.triggerBeatPulse(tick.isDownbeat);
      this.seqCells.forEach((cell, idx) => {
        cell.classList.toggle('active', idx === tick.step);
      });
      if (tick.isQuarter) {
        this.renderDeck();
        if (this.renderer.overlay.inspectedOperatorUid) this.renderInspector();
      }
    });

    on('beat:bpmChanged', ({ bpm, scale }) => {
      this.bpmEl.textContent = String(bpm);
      this.scaleEl.textContent = SCALE_LABELS[scale].name;
    });

    on('operator:fired', ({ operator, note, isSkill }) => {
      const def = getOperatorDef(operator.defId);
      this.audio.playOperatorSound(
        def.soundProfile,
        note,
        isSkill,
        this.engine.rootNote,
        this.engine.currentScale,
        this.engine.clock.currentBar,
        operator.elite,
      );
    });

    on('operator:skillTriggered', ({ operator, skillName, isPerfect }) => {
      const def = getOperatorDef(operator.defId);
      this.audio.playSkillFill(
        def.soundProfile,
        this.engine.rootNote,
        this.engine.currentScale,
        this.engine.clock.currentBar,
        isPerfect,
      );
      this.renderer.spawnParticles(
        operator.col + 0.5,
        operator.row + 0.5,
        isPerfect ? '#3ee8ff' : '#fbbf24',
        isPerfect ? 18 : 10,
        62,
        20,
      );
      this.showSkillCutin(operator.defId, skillName, isPerfect);
    });

    on('enemy:died', ({ enemy }) => {
      this.renderer.spawnParticles(enemy.x, enemy.y, '#f43f5e', 10, 56, 80);
    });

    on('battle:bossPhase2', ({ enemy, announcement, newScale }) => {
      this.audio.playBossPhase2(this.engine.rootNote, newScale);
      this.renderer.spawnParticles(enemy.x, enemy.y, '#fbbf24', 24, 84, 30);
      this.setHint(announcement, 4500);
    });

    on('ui:toast', ({ text }) => {
      this.setHint(text, 3200);
    });

    on('operator:retreated', () => this.audio.playRetreat());
    on('operator:died', ({ operator }) => {
      this.renderer.spawnParticles(operator.col + 0.5, operator.row + 0.5, '#ef4444', 12, 50, 75);
      if (this.renderer.overlay.inspectedOperatorUid === operator.uid) {
        this.renderer.overlay.inspectedOperatorUid = null;
        this.inspectorEl.style.display = 'none';
      }
      this.renderSequencerPips();
      this.renderDeck();
    });

    on('vfx:projectile', (payload) => this.renderer.spawnProjectileVfx(payload));
    on('vfx:floatingText', ({ x, y, text, color, scale }) =>
      this.renderer.spawnFloatingText(x, y, text, color, scale),
    );
    on('vfx:shake', ({ intensity, durationMs }) => this.renderer.triggerShake(intensity, durationMs));
    on('enemy:leaked', () => {
      this.audio.playLeak();
      this.renderer.triggerShake(4, 220);
    });

    on('battle:ended', ({ result }) => {
      if (result.victory) {
        this.audio.playVictory(this.engine.rootNote, this.engine.currentScale);
      }
      this.callbacks.onBattleComplete(result, this.currentSquad);
      this.showResultModal(result);
    });
  }

  private showResultModal(result: BattleResult): void {
    this.modalOverlay.style.display = 'flex';
    const nextId = result.victory ? this.callbacks.nextStageId : null;
    this.modalCard.innerHTML = `
      <h2>${result.victory ? `★ 作战胜利 ${'★'.repeat(result.stars)}${'☆'.repeat(3 - result.stars)}` : '✖ 防线失守'}</h2>
      <div class="result-grid">
        <div>节奏评分：<b style="color:#3ee8ff">${result.rhythmGrade}</b></div>
        <div>PERFECT 技能：<b>${result.perfectSkills}/${result.totalSkills}</b></div>
        <div>击杀：<b>${result.kills}/${result.totalEnemies}</b></div>
        <div>漏怪：<b>${result.leaks}</b></div>
        <div>声波结晶：<b style="color:#fbbf24">+${result.currencyEarned}</b></div>
        <div>干员经验：<b style="color:#34d399">+${result.expEarned}</b></div>
      </div>
      <p style="font-size:11px;margin-top:8px;">本局共演奏 ${result.recordedPattern.length} 个节拍音符</p>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px;">
        <button class="btn" id="btn-export-track">🎵 导出本局乐谱 (JSON)</button>
        <button class="btn" id="btn-res-retry">再打一次</button>
        ${nextId ? `<button class="btn primary" id="btn-res-next">下一关 (${nextId}) ▶</button>` : ''}
        <button class="btn ${!nextId ? 'primary' : ''}" id="btn-res-hub">返回大厅</button>
      </div>
    `;

    document.getElementById('btn-export-track')?.addEventListener('click', () => {
      const payload = {
        stage: this.currentStage.name,
        bpm: this.engine.clock.bpm,
        scale: this.engine.currentScale,
        rootNote: this.engine.rootNote,
        events: result.recordedPattern,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `beat-defense-${this.currentStage.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('btn-res-retry')?.addEventListener('click', () => {
      this.mount(this.currentStage, this.currentSquad, this.currentModifiers);
    });
    document.getElementById('btn-res-next')?.addEventListener('click', () => {
      if (nextId && this.callbacks.onNextStage) {
        this.callbacks.onNextStage(nextId);
      }
    });
    document.getElementById('btn-res-hub')?.addEventListener('click', () => {
      this.callbacks.onExitToHub();
    });
  }

  unmount(): void {
    if (this.toastTimer) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.cutinTimer) {
      window.clearTimeout(this.cutinTimer);
      this.cutinTimer = null;
    }
    for (const u of this.unsubs) u();
    this.unsubs = [];
    if (this.keydownHandler) {
      window.removeEventListener('keydown', this.keydownHandler);
      this.keydownHandler = null;
    }
    if (this.renderer?.app?.canvas) {
      for (const l of this.canvasListeners) {
        this.renderer.app.canvas.removeEventListener(l.type, l.fn);
      }
    }
    this.canvasListeners = [];
  }
}
