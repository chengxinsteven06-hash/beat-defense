import { AudioEngine } from './audio/audioEngine';
import { GameEngine } from './game/engine';
import { GameRenderer } from './render/renderer';
import { getStageById } from './data/maps';
import { SCALE_LABELS } from './core/scales';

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
        <div class="hud-pill lives">♥ <span id="hud-lives">${engine.lives}</span></div>
      </div>
      <div class="hud-group">
        <div class="hud-pill bpm">♪ <span id="hud-bpm">${stage.bpm}</span> BPM · <span id="hud-scale">${SCALE_LABELS[stage.scale].name}</span></div>
        <div class="hud-pill">敌人 <span id="hud-enemies">0/${engine.totalEnemies}</span></div>
      </div>
      <div class="hud-group">
        <button class="btn" id="btn-speed">1x</button>
        <button class="btn" id="btn-pause">暂停</button>
        <button class="btn" id="btn-mute">🔊 声音</button>
        <button class="btn" id="btn-restart">重开</button>
      </div>
    </div>
    <div class="hud-bottom">
      <div class="sequencer-strip" id="seq-strip">
        ${Array.from({ length: 16 }, (_, i) => `<div class="seq-cell ${i % 4 === 0 ? 'quarter' : ''}" data-step="${i}"></div>`).join('')}
      </div>
    </div>
    <div class="overlay-banner" id="start-overlay">
      <div class="overlay-card">
        <h2>🎵 节拍防线 · Beat Defense</h2>
        <p>P0 引擎预览：节拍时钟 · 网格寻路 · 实时合成节拍<br/>点击开始以激活 Web Audio 引擎</p>
        <button class="btn primary" id="btn-start">开始演习</button>
      </div>
    </div>
  `;

  const dpEl = document.getElementById('hud-dp')!;
  const livesEl = document.getElementById('hud-lives')!;
  const enemiesEl = document.getElementById('hud-enemies')!;
  const seqCells = Array.from(document.querySelectorAll<HTMLElement>('.seq-cell'));
  const startOverlay = document.getElementById('start-overlay')!;

  engine.bus.on('beat:step', (tick) => {
    audio.onBeatStep(tick.step, tick.bar, engine.rootNote, engine.currentScale);
    renderer.triggerBeatPulse(tick.isDownbeat);
    seqCells.forEach((cell, idx) => {
      cell.classList.toggle('active', idx === tick.step);
    });
  });

  document.getElementById('btn-start')!.addEventListener('click', async () => {
    await audio.init();
    startOverlay.style.display = 'none';
    engine.setPaused(false);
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
    engine.loadStage(stage);
  });

  let lastTime = performance.now();
  const loop = (now: number) => {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    engine.update(dt);
    renderer.render(engine, dt);

    dpEl.textContent = String(engine.dp);
    livesEl.textContent = String(engine.lives);
    enemiesEl.textContent = `${engine.kills + engine.leaks}/${engine.totalEnemies}`;

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

bootstrap();
