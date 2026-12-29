import { AudioEngine } from './audio/audioEngine';
import { GameEngine, type BattleModifiers } from './game/engine';
import { SaveManager } from './game/saveManager';
import { RoguelikeManager } from './game/roguelike';
import { GameRenderer } from './render/renderer';
import { BattleView } from './ui/battleView';
import { HubView } from './ui/hubView';
import { STAGES, getStageById } from './data/maps';
import { getOperatorDef } from './data/operators';
import { evaluateAchievements } from './data/achievements';
import { getScaleNote } from './core/scales';
import type { StageDef } from './types/game';

async function bootstrap(): Promise<void> {
  const canvasContainer = document.getElementById('canvas-container')!;
  const uiRoot = document.getElementById('ui-root')!;

  const save = new SaveManager();
  const rogue = new RoguelikeManager();
  const engine = new GameEngine();
  const audio = new AudioEngine();
  const renderer = new GameRenderer();
  await renderer.init(canvasContainer);

  const applySettings = () => {
    const s = save.data.settings;
    audio.setMuted(s.muted);
    audio.setVolumes(s.masterVolume, s.sfxVolume, s.backingVolume);
    renderer.showDamageNumbers = s.showDamageNumbers;
    renderer.enableScreenShake = s.screenShake;
  };
  applySettings();

  engine.bus.on('enemy:spawned', ({ enemy }) => {
    save.recordEnemyDiscovered(enemy.defId);
  });

  const runAchievementCheck = (): string[] => {
    const unlocked = evaluateAchievements(save.data);
    if (unlocked.length > 0) {
      save.save();
    }
    return unlocked.map((a) => `${a.icon}${a.name}(+◈${a.reward})`);
  };

  let mode: 'hub' | 'battle' = 'hub';
  let activeBattleView: BattleView | null = null;
  let lastModifiers: BattleModifiers = {};
  let pendingHubToast: string | null = null;

  const showHub = () => {
    mode = 'hub';
    activeBattleView?.unmount();
    activeBattleView = null;
    engine.setPaused(true);
    if (pendingHubToast) {
      const msg = pendingHubToast;
      pendingHubToast = null;
      hubView.showToast(msg);
    } else {
      hubView.render();
    }
  };

  const launchBattle = (stage: StageDef, squadIds: string[], modifiers: BattleModifiers) => {
    mode = 'battle';
    lastModifiers = modifiers;
    const stageIdx = STAGES.findIndex((s) => s.id === stage.id);
    const nextStageId =
      !stage.isRoguelike && !stage.isEndless && !stage.isDaily && stageIdx >= 0 && stageIdx + 1 < STAGES.length
        ? STAGES[stageIdx + 1].id
        : null;

    activeBattleView = new BattleView(uiRoot, engine, audio, renderer, {
      nextStageId,
      onExitToHub: () => showHub(),
      onBattleComplete: (result, usedSquad) => {
        save.applyBattleResult(result, usedSquad);

        if (stage.isRoguelike) {
          const outcome = rogue.completeBattleNode(result.victory, result.leaks);
          if (outcome.crystalsReward > 0) {
            save.data.currency += outcome.crystalsReward;
            if (outcome.runCompleted) {
              save.data.stats.roguelikeClears += 1;
            }
            save.save();
          }
        } else if (stage.isEndless) {
          save.data.endlessBestWave = Math.max(save.data.endlessBestWave, engine.endlessWave);
          save.data.endlessBestScore = Math.max(save.data.endlessBestScore, engine.endlessScore);
          save.save();
        } else if (stage.isDaily && result.victory) {
          const dateKey = stage.id.replace('daily_', '');
          const score =
            result.kills * 25 +
            result.stars * 400 +
            result.perfectSkills * 120 +
            result.riskLevel * 150;
          const prev = save.data.dailyRecords[dateKey];
          if (!prev || score > prev.score) {
            save.data.dailyRecords[dateKey] = { score, stars: result.stars };
            save.save();
          }
        }

        const unlocked = runAchievementCheck();
        if (unlocked.length > 0) {
          pendingHubToast = `🏆 达成成就：${unlocked.join(' · ')}`;
        }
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

  const hubView = new HubView(uiRoot, save, rogue, {
    onUnlockAudio: () => audio.init(),
    onLaunchBattle: (stage, squad, modifiers) => launchBattle(stage, squad, modifiers),
    onSettingsChanged: () => applySettings(),
    onCheckAchievements: () => runAchievementCheck(),
    onPreviewOperatorSound: async (opId) => {
      await audio.init();
      const def = getOperatorDef(opId);
      const elite = save.data.operators[opId]?.elite ?? 0;
      const note = getScaleNote('C', 'major', def.noteDegree, def.octave, 0);
      audio.playOperatorSound(def.soundProfile, note, false, 'C', 'major', 0, elite);
      window.setTimeout(() => {
        audio.playSkillFill(def.soundProfile, 'C', 'major', 0, true);
      }, 220);
    },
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
