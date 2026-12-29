import { AudioEngine } from './audio/audioEngine';
import { GameEngine } from './game/engine';
import { GameRenderer } from './render/renderer';
import { getStageById } from './data/maps';
import { CLASS_LABELS, getOperatorDef } from './data/operators';
import { SCALE_LABELS } from './core/scales';
import type { Direction } from './types/game';

async function bootstrap(): Promise<void> {
  const canvasContainer = document.getElementById('canvas-container')!;
  const uiRoot = document.getElementById('ui-root')!;

  const engine = new GameEngine();
  const audio = new AudioEngine();
  const renderer = new GameRenderer();
  await renderer.init(canvasContainer);

  const stage = getStageById('1-1');
  engine.loadStage(stage);
  engine.setPaused(true);

  uiRoot.innerHTML = `
    <div class="hud-top">
      <div class="hud-group">
        <div class="hud-pill" id="hud-stage">${stage.name}</div>
        <div class="hud-pill dp">DP <span id="hud-dp">${engine.dp}</span></div>
        <div class="hud-pill">部署 <span id="hud-deploy">0/${engine.deployLimit}</span></div>
        <div class="hud-pill lives">♥ <span id="hud-lives">${engine.lives}</span></div>
      </div>
      <div class="hud-group">
        <div class="hud-pill bpm">♪ <span id="hud-bpm">${stage.bpm}</span> BPM · <span id="hud-scale">${SCALE_LABELS[stage.scale].name}</span></div>
        <div class="hud-pill">击杀 <span id="hud-enemies">0/${engine.totalEnemies}</span></div>
      </div>
      <div class="hud-group">
        <button class="btn" id="btn-speed">1x</button>
        <button class="btn" id="btn-pause">暂停</button>
        <button class="btn" id="btn-mute">🔊 声音</button>
        <button class="btn" id="btn-restart">重开</button>
      </div>
    </div>

    <div class="deploy-hint" id="deploy-hint" style="display:none;"></div>
    <div class="inspector-panel" id="inspector-panel" style="display:none;"></div>

    <div class="hud-bottom">
      <div class="operator-deck" id="operator-deck"></div>
      <div class="sequencer-strip" id="seq-strip">
        ${Array.from({ length: 16 }, (_, i) => `<div class="seq-cell ${i % 4 === 0 ? 'quarter' : ''}" data-step="${i}"></div>`).join('')}
      </div>
    </div>

    <div class="overlay-banner" id="modal-overlay">
      <div class="overlay-card" id="modal-card">
        <h2>🎵 节拍防线 · Beat Defense</h2>
        <p>
          参考《明日方舟》战术 × 实时音乐编曲：<br/>
          • 每拍自动回复 1 DP，近战放地面阻挡、远程放高台输出<br/>
          • 点选干员 → 点击高亮地块 → 拖动/点击确定朝向<br/>
          • 点击已部署干员可调整<b>发声拍点</b>或<b>撤退返费</b>
        </p>
        <button class="btn primary" id="btn-start">开始演习 (1-1)</button>
      </div>
    </div>
  `;

  const dpEl = document.getElementById('hud-dp')!;
  const deployEl = document.getElementById('hud-deploy')!;
  const livesEl = document.getElementById('hud-lives')!;
  const enemiesEl = document.getElementById('hud-enemies')!;
  const deckEl = document.getElementById('operator-deck')!;
  const hintEl = document.getElementById('deploy-hint')!;
  const inspectorEl = document.getElementById('inspector-panel')!;
  const modalOverlay = document.getElementById('modal-overlay')!;
  const modalCard = document.getElementById('modal-card')!;
  const seqCells = Array.from(document.querySelectorAll<HTMLElement>('.seq-cell'));

  const setHint = (msg: string | null) => {
    if (!msg) {
      hintEl.style.display = 'none';
    } else {
      hintEl.style.display = 'block';
      hintEl.textContent = msg;
    }
  };

  const renderSequencerPips = () => {
    for (let step = 0; step < 16; step++) {
      const cell = seqCells[step];
      const pips: string[] = [];
      for (const op of engine.operators) {
        const def = getOperatorDef(op.defId);
        const interval = Math.max(1, def.attackStepInterval);
        if (((step - op.stepOffset) % interval + interval) % interval === 0) {
          pips.push(`<span class="seq-pip" style="background:${def.color}"></span>`);
        }
      }
      cell.innerHTML = pips.join('');
    }
  };

  const renderDeck = () => {
    deckEl.innerHTML = engine.squadIds
      .map((id) => {
        const def = getOperatorDef(id);
        const cls = CLASS_LABELS[def.opClass];
        const deployed = engine.isOperatorDeployed(id);
        const cd = engine.getRedeployCooldown(id);
        const canAfford = engine.dp >= def.cost && engine.operators.length < engine.deployLimit;
        const disabled = deployed || cd > 0 || !canAfford;
        const selected = renderer.overlay.selectedCardDefId === id;

        return `
          <div class="op-card ${selected ? 'selected' : ''} ${disabled ? 'disabled' : ''}" data-op-id="${id}">
            <div class="op-card-top">
              <span>${cls.icon} ${cls.name}</span>
              <span class="op-cost">${def.cost}</span>
            </div>
            <div class="op-name">${def.name}</div>
            <div class="op-meta">${def.placement === 'melee' ? '地面·阻' + def.blockCount : '高台·远程'}</div>
            <div class="op-bar" style="background:${def.color}"></div>
            ${deployed ? '<div class="op-cd-overlay">已部署</div>' : ''}
            ${!deployed && cd > 0 ? `<div class="op-cd-overlay">冷却 ${Math.ceil(cd)}拍</div>` : ''}
          </div>
        `;
      })
      .join('');

    deckEl.querySelectorAll<HTMLElement>('.op-card').forEach((card) => {
      card.addEventListener('click', () => {
        const opId = card.dataset.opId!;
        if (engine.isOperatorDeployed(opId) || engine.getRedeployCooldown(opId) > 0) return;
        const def = getOperatorDef(opId);
        if (engine.dp < def.cost) return;

        if (renderer.overlay.selectedCardDefId === opId) {
          renderer.overlay.selectedCardDefId = null;
          renderer.overlay.pendingDeploy = null;
          setHint(null);
        } else {
          renderer.overlay.selectedCardDefId = opId;
          renderer.overlay.pendingDeploy = null;
          renderer.overlay.inspectedOperatorUid = null;
          inspectorEl.style.display = 'none';
          setHint(`已选中【${def.name}】— 请点击高亮${def.placement === 'melee' ? '地面' : '高台'}地块部署（右键取消）`);
        }
        renderDeck();
      });
    });
  };

  const renderInspector = () => {
    const uid = renderer.overlay.inspectedOperatorUid;
    const op = engine.operators.find((o) => o.uid === uid);
    if (!op) {
      inspectorEl.style.display = 'none';
      return;
    }
    const def = getOperatorDef(op.defId);
    const refund = Math.ceil(def.cost * 0.5);
    inspectorEl.style.display = 'flex';
    inspectorEl.innerHTML = `
      <h3><span>${def.name}</span><span style="font-size:11px;color:#8ba0c6">${def.codename}</span></h3>
      <div class="inspector-stats">
        <div>HP: ${Math.ceil(op.hp)}/${op.maxHp}</div>
        <div>ATK: ${op.atk}</div>
        <div>DEF: ${op.def}</div>
        <div>阻挡: ${op.blockedEnemyIds.length}/${op.blockCount}</div>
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

    document.getElementById('btn-step-prev')!.addEventListener('click', () => {
      engine.setOperatorStepOffset(op.uid, op.stepOffset - 1);
      renderSequencerPips();
      renderInspector();
    });
    document.getElementById('btn-step-next')!.addEventListener('click', () => {
      engine.setOperatorStepOffset(op.uid, op.stepOffset + 1);
      renderSequencerPips();
      renderInspector();
    });
    document.getElementById('btn-retreat')!.addEventListener('click', () => {
      engine.retreatOperator(op.uid);
      renderer.overlay.inspectedOperatorUid = null;
      inspectorEl.style.display = 'none';
      renderSequencerPips();
      renderDeck();
    });
  };

  // Pointer interactions on PixiJS canvas
  const canvas = renderer.app.canvas;
  let pointerDownOnPending = false;

  canvas.addEventListener('pointermove', (e) => {
    renderer.overlay.hoverGrid = renderer.clientToGrid(e.clientX, e.clientY);
    if (renderer.overlay.pendingDeploy) {
      const pd = renderer.overlay.pendingDeploy;
      const dir = renderer.getDirectionFromTileToClient(pd.col, pd.row, e.clientX, e.clientY);
      if (dir) pd.facing = dir;
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 2) {
      renderer.overlay.selectedCardDefId = null;
      renderer.overlay.pendingDeploy = null;
      setHint(null);
      renderDeck();
      return;
    }

    const grid = renderer.clientToGrid(e.clientX, e.clientY);
    if (!grid) return;

    // Step 2: Confirm pending deployment direction on click
    if (renderer.overlay.pendingDeploy) {
      const pd = renderer.overlay.pendingDeploy;
      const dir = renderer.getDirectionFromTileToClient(pd.col, pd.row, e.clientX, e.clientY);
      const facing: Direction = dir ?? pd.facing;
      const deployed = engine.deployOperator(pd.defId, pd.col, pd.row, facing);
      renderer.overlay.pendingDeploy = null;
      renderer.overlay.selectedCardDefId = null;
      setHint(null);
      if (deployed) {
        audio.playDeploy();
        renderSequencerPips();
      }
      renderDeck();
      return;
    }

    // Step 1: Select deploy tile when card is active
    if (renderer.overlay.selectedCardDefId) {
      const defId = renderer.overlay.selectedCardDefId;
      const check = engine.canDeploy(defId, grid.col, grid.row);
      if (check.ok) {
        renderer.overlay.pendingDeploy = { defId, col: grid.col, row: grid.row, facing: 'right' };
        pointerDownOnPending = true;
        setHint('移动鼠标选择朝向，松开或再次点击确认部署（右键取消）');
      } else if (check.reason) {
        setHint(`无法部署：${check.reason}`);
      }
      return;
    }

    // Otherwise inspect deployed operator on clicked tile
    const existing = engine.getOperatorAt(grid.col, grid.row);
    if (existing) {
      renderer.overlay.inspectedOperatorUid = existing.uid;
      renderInspector();
    } else {
      renderer.overlay.inspectedOperatorUid = null;
      inspectorEl.style.display = 'none';
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!pointerDownOnPending || !renderer.overlay.pendingDeploy) return;
    pointerDownOnPending = false;
    const pd = renderer.overlay.pendingDeploy;
    // If user dragged away from center to pick facing, deploy immediately on release!
    const dir = renderer.getDirectionFromTileToClient(pd.col, pd.row, e.clientX, e.clientY);
    if (dir) {
      const deployed = engine.deployOperator(pd.defId, pd.col, pd.row, dir);
      renderer.overlay.pendingDeploy = null;
      renderer.overlay.selectedCardDefId = null;
      setHint(null);
      if (deployed) {
        audio.playDeploy();
        renderSequencerPips();
      }
      renderDeck();
    }
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      renderer.overlay.selectedCardDefId = null;
      renderer.overlay.pendingDeploy = null;
      renderer.overlay.inspectedOperatorUid = null;
      inspectorEl.style.display = 'none';
      setHint(null);
      renderDeck();
    }
  });

  // Wire engine events to audio & renderer
  engine.bus.on('beat:step', (tick) => {
    audio.onBeatStep(tick.step, tick.bar, engine.rootNote, engine.currentScale);
    renderer.triggerBeatPulse(tick.isDownbeat);
    seqCells.forEach((cell, idx) => {
      cell.classList.toggle('active', idx === tick.step);
    });
    if (tick.isQuarter) {
      renderDeck();
      if (renderer.overlay.inspectedOperatorUid) renderInspector();
    }
  });

  engine.bus.on('operator:fired', ({ operator, note, isSkill }) => {
    const def = getOperatorDef(operator.defId);
    audio.playOperatorSound(
      def.soundProfile,
      note,
      isSkill,
      engine.rootNote,
      engine.currentScale,
      engine.clock.currentBar,
    );
  });

  engine.bus.on('operator:retreated', () => {
    audio.playRetreat();
  });

  engine.bus.on('operator:died', ({ operator }) => {
    if (renderer.overlay.inspectedOperatorUid === operator.uid) {
      renderer.overlay.inspectedOperatorUid = null;
      inspectorEl.style.display = 'none';
    }
    renderSequencerPips();
    renderDeck();
  });

  engine.bus.on('vfx:projectile', (payload) => {
    renderer.spawnProjectileVfx(payload);
  });

  engine.bus.on('vfx:floatingText', ({ x, y, text, color, scale }) => {
    renderer.spawnFloatingText(x, y, text, color, scale);
  });

  engine.bus.on('enemy:leaked', () => {
    audio.playLeak();
    renderer.triggerShake(4, 220);
  });

  engine.bus.on('battle:stateChanged', ({ state }) => {
    if (state === 'victory' || state === 'defeat') {
      const stars = state === 'victory' ? (engine.leaks === 0 ? 3 : engine.leaks <= 2 ? 2 : 1) : 0;
      if (state === 'victory') audio.playVictory(engine.rootNote, engine.currentScale);
      modalOverlay.style.display = 'flex';
      modalCard.innerHTML = `
        <h2>${state === 'victory' ? `★ 作战胜利 ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}` : '✖ 防线失守'}</h2>
        <p>击杀 ${engine.kills}/${engine.totalEnemies} · 漏怪 ${engine.leaks} · 记录音符 ${engine.recordedPattern.length} 拍</p>
        <button class="btn primary" id="btn-replay">再来一局</button>
      `;
      document.getElementById('btn-replay')!.addEventListener('click', () => {
        modalOverlay.style.display = 'none';
        renderer.clearVfx();
        engine.loadStage(stage);
        renderSequencerPips();
        renderDeck();
      });
    }
  });

  document.getElementById('btn-start')!.addEventListener('click', async () => {
    await audio.init();
    modalOverlay.style.display = 'none';
    engine.setPaused(false);
    renderDeck();
  });

  let speed = 1;
  document.getElementById('btn-speed')!.addEventListener('click', (e) => {
    speed = speed === 1 ? 2 : 1;
    engine.setSpeed(speed);
    (e.currentTarget as HTMLButtonElement).textContent = `${speed}x`;
  });

  document.getElementById('btn-pause')!.addEventListener('click', (e) => {
    const next = engine.state !== 'paused';
    engine.setPaused(next);
    (e.currentTarget as HTMLButtonElement).textContent = next ? '继续' : '暂停';
  });

  document.getElementById('btn-mute')!.addEventListener('click', (e) => {
    audio.setMuted(!audio.isMuted);
    (e.currentTarget as HTMLButtonElement).textContent = audio.isMuted ? '🔇 静音' : '🔊 声音';
  });

  document.getElementById('btn-restart')!.addEventListener('click', () => {
    modalOverlay.style.display = 'none';
    renderer.clearVfx();
    renderer.overlay.selectedCardDefId = null;
    renderer.overlay.pendingDeploy = null;
    renderer.overlay.inspectedOperatorUid = null;
    inspectorEl.style.display = 'none';
    engine.loadStage(stage);
    renderSequencerPips();
    renderDeck();
  });

  renderDeck();
  renderSequencerPips();

  let lastTime = performance.now();
  const loop = (now: number) => {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    engine.update(dt);
    renderer.render(engine, dt);

    dpEl.textContent = String(engine.dp);
    deployEl.textContent = `${engine.operators.length}/${engine.deployLimit}`;
    livesEl.textContent = String(engine.lives);
    enemiesEl.textContent = `${engine.kills}/${engine.totalEnemies}`;

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

bootstrap();
