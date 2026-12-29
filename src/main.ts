import { AudioEngine } from './audio/audioEngine';
import { GameEngine, type BattleModifiers } from './game/engine';
import { SaveManager } from './game/saveManager';
import { GameRenderer } from './render/renderer';
import { BattleView } from './ui/battleView';
import { HubView } from './ui/hubView';
import { STAGES, getStageById } from './data/maps';
import type { StageDef } from './types/game';

async function bootstrap(): Promise<void> {
  const canvasContainer = document.getElementById('canvas-container')!;
  const uiRoot = document.getElementById('ui-root')!;

  const save = new SaveManager();
  const engine = new GameEngine();
  const audio = new AudioEngine();
  const renderer = new GameRenderer();
  await renderer.init(canvasContainer);

  // Sync audio & renderer settings from save
  audio.setMuted(save.data.settings.muted);
  audio.setVolumes(
    save.data.settings.masterVolume,
    save.data.settings.sfxVolume,
    save.data.settings.backingVolume,
  );
  renderer.showDamageNumbers = save.data.settings.showDamageNumbers;
  renderer.enableScreenShake = save.data.settings.screenShake;

  // Track discovered enemies automatically
  engine.bus.on('enemy:spawned', ({ enemy }) => {
    save.recordEnemyDiscovered(enemy.defId);
  });

  let mode: 'hub' | 'battle' = 'hub';
  let activeBattleView: BattleView | null = null;
  let lastModifiers: BattleModifiers = {};

  const showHub = () => {
    mode = 'hub';
    activeBattleView?.unmount();
    activeBattleView = null;
    engine.setPaused(true);
    hubView.render();
  };

  const launchBattle = (stage: StageDef, squadIds: string[], modifiers: BattleModifiers) => {
    mode = 'battle';
    lastModifiers = modifiers;
    const stageIdx = STAGES.findIndex((s) => s.id === stage.id);
    const nextStageId = stageIdx >= 0 && stageIdx + 1 < STAGES.length ? STAGES[stageIdx + 1].id : null;

    activeBattleView = new BattleView(uiRoot, engine, audio, renderer, {
      nextStageId,
      onExitToHub: () => showHub(),
      onBattleComplete: (result, usedSquad) => {
        save.applyBattleResult(result, usedSquad);
      },
      onNextStage: (nextId) => {
        const nextStage = getStageById(nextId);
        launchBattle(nextStage, save.data.squad, {
          ...lastModifiers,
          operatorProgress: save.data.operators,
        });
      },
    });
    activeBattleView.mount(stage, squadIds, modifiers);
  };

  const hubView = new HubView(uiRoot, save, {
    onUnlockAudio: () => audio.init(),
    onLaunchBattle: (stage, squad, modifiers) => launchBattle(stage, squad, modifiers),
  });

  showHub();

  let lastTime = performance.now();
  const loop = (now: number) => {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    if (mode === 'battle') {
      engine.update(dt);
      renderer.render(engine, dt);
      activeBattleView?.tickHud();
    }

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

bootstrap();
