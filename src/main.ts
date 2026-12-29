import { AudioEngine } from './audio/audioEngine';
import { GameEngine } from './game/engine';
import { GameRenderer } from './render/renderer';
import { STAGES, getStageById } from './data/maps';
import { CLASS_LABELS, getOperatorDef, OPERATOR_LIST } from './data/operators';
import { SCALE_LABELS } from './core/scales';
import type { Direction } from './types/game';

async function bootstrap(): Promise<void> {
  const canvasContainer = document.getElementById('canvas-container')!;
  const uiRoot = document.getElementById('ui-root')!;

  const engine = new GameEngine();
  const audio = new AudioEngine();
  const renderer = new GameRenderer();
  await renderer.init(canvasContainer);

  let currentStage = getStageById('1-1');
  const defaultSquad = OPERATOR_LIST.slice(0, 8).map((o) => o.id);
  engine.loadStage(currentStage, defaultSquad);
  engine.setPaused(true);

  uiRoot.innerHTML = `
    <div class="hud-top">
      <div class="hud-group">
        <div class="hud-pill" id="hud-stage">${currentStage.name}</div>
        <div class="hud-pill dp">DP <span id="hud-dp">${engine.dp}</span></div>
        <div class="hud-pill">部署 <span id="hud-deploy">0/${engine.deployLimit}</span></div>
        <div class="hud-pill lives">♥ <span id="hud-lives">${engine.lives}</span></div>
      </div>
      <div class="hud-group">
        <div class="hud-pill bpm">♪ <span id="hud-bpm">${currentStage.bpm}</span> BPM · <span id="hud-scale">${SCALE_LABELS[currentStage.scale].name}</span></div>
        <div class="hud-pill">击杀 <span id="hud-enemies">0/${engine.totalEnemies}</span></div>
      </div>
      <div class="hud-group">
        <select class="btn" id="stage-select">
          ${STAGES.map((s) => `<option value="${s.id}">${s.name}</option>`).join('')}
        </select>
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
          P2 完整战斗系统：12 干员 · SP 卡拍技能 · 12 敌种 · Boss 二阶段变速变调<br/>
          • 点击干员 → 选地块 → 选朝向部署<br/>
          • 技能充能满后点击干员施放，<b>踩准拍点触发 PERFECT +20%</b>！
        </p>
        <button class="btn primary" id="btn-start">开始演习</button>
      </div>
    </div>
  `;

  const stageEl = document.getElementById('hud-stage')!;
  const bpmEl = document.getElementById('hud-bpm')!;
  const scaleEl = document.getElementById('hud-scale')!;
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

  let toastTimer: number | null = null;
  const setHint = (msg: string | null, autoHideMs?: number) => {
    if (toastTimer) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (!msg) {
      hintEl.style.display = 'none';
    } else {
      hintEl.style.display = 'block';
      hintEl.textContent = msg;
      if (autoHideMs) {
        toastTimer = window.setTimeout(() => {
          hintEl.style.display = 'none';
        }, autoHideMs);
      }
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
            <div class="op-meta">${def.placement === 'melee' ? '地面·阻' + def.blockCount : def.placement === 'both' ? '全地形' : '高台·远程'}</div>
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
          setHint(`已选中【${def.name}】— 点击高亮地块部署（右键取消）`);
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
    const skill = engine.getActiveSkill(op);
    const refund = Math.ceil(def.cost * 0.5);
    const skillReady = op.sp >= op.maxSp && op.skillActiveRemainingBeats <= 0 && !op.skillQueued;
    const skillOn = op.skillActiveRemainingBeats > 0;

    inspectorEl.style.display = 'flex';
    inspectorEl.innerHTML = `
      <h3><span>${def.name}</span><span style="font-size:11px;color:#8ba0c6">${def.codename}</span></h3>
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
      engine.triggerOperatorSkill(op.uid);
      renderInspector();
    });
    document.getElementById('btn-auto-skill')?.addEventListener('click', () => {
      engine.toggleOperatorAutoSkill(op.uid);
      renderInspector();
    });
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

  // Pointer interactions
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

    if (renderer.overlay.selectedCardDefId) {
      const defId = renderer.overlay.selectedCardDefId;
      const check = engine.canDeploy(defId, grid.col, grid.row);
      if (check.ok) {
        renderer.overlay.pendingDeploy = { defId, col: grid.col, row: grid.row, facing: 'right' };
        pointerDownOnPending = true;
        setHint('拖动选择朝向并松开（或点击确定）');
      } else if (check.reason) {
        setHint(`无法部署：${check.reason}`, 1800);
      }
      return;
    }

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
    } else if (e.code === 'Space' && renderer.overlay.inspectedOperatorUid) {
      e.preventDefault();
      engine.triggerOperatorSkill(renderer.overlay.inspectedOperatorUid);
      renderInspector();
    }
  });

  // Engine event listeners
  engine.bus.on('beat:step', (tick) => {
    audio.setIntensity(Math.min(1, engine.enemies.length / 8));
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

  engine.bus.on('beat:bpmChanged', ({ bpm, scale }) => {
    bpmEl.textContent = String(bpm);
    scaleEl.textContent = SCALE_LABELS[scale].name;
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
      operator.elite,
    );
  });

  engine.bus.on('operator:skillTriggered', ({ operator, isPerfect }) => {
    const def = getOperatorDef(operator.defId);
    audio.playSkillFill(def.soundProfile, engine.rootNote, engine.currentScale, engine.clock.currentBar, isPerfect);
  });

  engine.bus.on('battle:bossPhase2', ({ announcement, newScale }) => {
    audio.playBossPhase2(engine.rootNote, newScale);
    setHint(announcement, 4500);
  });

  engine.bus.on('operator:retreated', () => audio.playRetreat());
  engine.bus.on('operator:died', ({ operator }) => {
    if (renderer.overlay.inspectedOperatorUid === operator.uid) {
      renderer.overlay.inspectedOperatorUid = null;
      inspectorEl.style.display = 'none';
    }
    renderSequencerPips();
    renderDeck();
  });

  engine.bus.on('vfx:projectile', (payload) => renderer.spawnProjectileVfx(payload));
  engine.bus.on('vfx:floatingText', ({ x, y, text, color, scale }) => renderer.spawnFloatingText(x, y, text, color, scale));
  engine.bus.on('vfx:shake', ({ intensity, durationMs }) => renderer.triggerShake(intensity, durationMs));
  engine.bus.on('enemy:leaked', () => {
    audio.playLeak();
    renderer.triggerShake(4, 220);
  });

  engine.bus.on('battle:ended', ({ result }) => {
    if (result.victory) audio.playVictory(engine.rootNote, engine.currentScale);
    modalOverlay.style.display = 'flex';
    modalCard.innerHTML = `
      <h2>${result.victory ? `★ 作战胜利 ${'★'.repeat(result.stars)}${'☆'.repeat(3 - result.stars)}` : '✖ 防线失守'}</h2>
      <p>
        节奏评分：<b>${result.rhythmGrade}</b> · PERFECT 技能 ${result.perfectSkills}/${result.totalSkills}<br/>
        击杀 ${result.kills}/${result.totalEnemies} · 漏怪 ${result.leaks} · 记录音符 ${result.recordedPattern.length} 拍
      </p>
      <button class="btn primary" id="btn-replay">再来一局</button>
    `;
    document.getElementById('btn-replay')!.addEventListener('click', () => {
      modalOverlay.style.display = 'none';
      renderer.clearVfx();
      engine.loadStage(currentStage, defaultSquad);
      renderSequencerPips();
      renderDeck();
    });
  });

  const reloadStage = (stageId: string) => {
    currentStage = getStageById(stageId);
    stageEl.textContent = currentStage.name;
    modalOverlay.style.display = 'none';
    renderer.clearVfx();
    renderer.overlay.selectedCardDefId = null;
    renderer.overlay.pendingDeploy = null;
    renderer.overlay.inspectedOperatorUid = null;
    inspectorEl.style.display = 'none';
    engine.loadStage(currentStage, defaultSquad);
    renderSequencerPips();
    renderDeck();
  };

  document.getElementById('stage-select')!.addEventListener('change', (e) => {
    reloadStage((e.currentTarget as HTMLSelectElement).value);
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

  document.getElementById('btn-restart')!.addEventListener('click', () => reloadStage(currentStage.id));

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
