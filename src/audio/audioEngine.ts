import * as Tone from 'tone';
import type { ScaleType } from '../types/game';
import { getScaleNote, getScaleChord } from '../core/scales';

/**
 * Web Audio / Tone.js procedural synthesizer engine.
 * Supports all 12 operator sound profiles, musical skill fills, dynamic backing groove,
 * boss phase 2 transitions, and WAV/pattern preview export.
 */
export class AudioEngine {
  private initialized = false;
  private muted = false;
  private masterVolume = 0.75;
  private backingVolume = 0.42;
  private sfxVolume = 0.85;
  private intensity = 0.3; // 0..1 wave intensity

  private limiter: Tone.Limiter | null = null;
  private masterGain: Tone.Gain | null = null;
  private backingGain: Tone.Gain | null = null;
  private sfxGain: Tone.Gain | null = null;
  private reverb: Tone.Reverb | null = null;
  private delay: Tone.FeedbackDelay | null = null;

  // Backing instruments
  private kickSynth: Tone.MembraneSynth | null = null;
  private hihatSynth: Tone.MetalSynth | null = null;
  private bassSynth: Tone.MonoSynth | null = null;

  // 12 Operator Voices
  private snareNoise: Tone.NoiseSynth | null = null;
  private snareTone: Tone.MembraneSynth | null = null;
  private bladeSynth: Tone.MetalSynth | null = null;
  private hammerSynth: Tone.MembraneSynth | null = null;
  private bellSynth: Tone.PolySynth | null = null;
  private pluckSynth: Tone.PolySynth | null = null;
  private mortarSynth: Tone.MembraneSynth | null = null;
  private teslaSynth: Tone.PolySynth | null = null;
  private laserSynth: Tone.PolySynth | null = null;
  private padSynth: Tone.PolySynth | null = null;
  private chimeSynth: Tone.PolySynth | null = null;
  private subSynth: Tone.MonoSynth | null = null;
  private poisonSynth: Tone.NoiseSynth | null = null;
  private poisonFilter: Tone.Filter | null = null;
  private uiSynth: Tone.Synth | null = null;

  get isInitialized(): boolean {
    return this.initialized;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  setIntensity(level: number): void {
    this.intensity = Math.max(0, Math.min(1, level));
  }

  async init(): Promise<void> {
    if (this.initialized) {
      if (Tone.getContext().state !== 'running') {
        await Tone.start();
      }
      return;
    }

    try {
      await Tone.start();
      this.limiter = new Tone.Limiter(-2).toDestination();
      this.masterGain = new Tone.Gain(this.muted ? 0 : this.masterVolume).connect(this.limiter);
      this.backingGain = new Tone.Gain(this.backingVolume).connect(this.masterGain);
      this.sfxGain = new Tone.Gain(this.sfxVolume).connect(this.masterGain);
      this.reverb = new Tone.Reverb({ decay: 1.7, wet: 0.24 }).connect(this.sfxGain);
      this.delay = new Tone.FeedbackDelay({ delayTime: '8n', feedback: 0.25, wet: 0.22 }).connect(this.reverb);

      // Backing rhythm section
      this.kickSynth = new Tone.MembraneSynth({
        pitchDecay: 0.04,
        octaves: 5,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.002, decay: 0.22, sustain: 0.01, release: 0.2 },
      }).connect(this.backingGain);

      this.hihatSynth = new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: 0.04, release: 0.01 },
        harmonicity: 5.1,
        modulationIndex: 32,
        resonance: 4400,
        octaves: 1.5,
      }).connect(this.backingGain);
      this.hihatSynth.volume.value = -17;

      this.bassSynth = new Tone.MonoSynth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.01, decay: 0.18, sustain: 0.22, release: 0.24 },
        filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.2, baseFrequency: 165, octaves: 2 },
      }).connect(this.backingGain);
      this.bassSynth.volume.value = -11;

      // 1. Snare (鼓手·迅)
      this.snareNoise = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: 0.085, sustain: 0, release: 0.04 },
      }).connect(this.sfxGain);
      this.snareNoise.volume.value = -10;

      this.snareTone = new Tone.MembraneSynth({
        pitchDecay: 0.02,
        octaves: 2,
        envelope: { attack: 0.001, decay: 0.08, sustain: 0, release: 0.05 },
      }).connect(this.sfxGain);
      this.snareTone.volume.value = -8;

      // 2. Blade (剑舞·刃)
      this.bladeSynth = new Tone.MetalSynth({
        envelope: { attack: 0.002, decay: 0.16, release: 0.08 },
        harmonicity: 7.2,
        modulationIndex: 24,
        resonance: 5200,
        octaves: 1.8,
      }).connect(this.reverb);
      this.bladeSynth.volume.value = -12;

      // 3. Hammer (雷锤)
      this.hammerSynth = new Tone.MembraneSynth({
        pitchDecay: 0.08,
        octaves: 6,
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.002, decay: 0.34, sustain: 0.02, release: 0.28 },
      }).connect(this.reverb);
      this.hammerSynth.volume.value = -4;

      // 4. Bell (磐石)
      this.bellSynth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 3.5,
        modulationIndex: 10,
        envelope: { attack: 0.004, decay: 0.45, sustain: 0.05, release: 0.5 },
      }).connect(this.reverb);
      this.bellSynth.volume.value = -10;

      // 5. Pluck (鹰眼)
      this.pluckSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.002, decay: 0.14, sustain: 0.02, release: 0.12 },
      }).connect(this.reverb);
      this.pluckSynth.volume.value = -9;

      // 6. Mortar (迫击炮手)
      this.mortarSynth = new Tone.MembraneSynth({
        pitchDecay: 0.12,
        octaves: 7,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.005, decay: 0.45, sustain: 0.01, release: 0.35 },
      }).connect(this.delay);
      this.mortarSynth.volume.value = -5;

      // 7. Tesla (特斯拉)
      this.teslaSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.003, decay: 0.12, sustain: 0.04, release: 0.18 },
      }).connect(this.delay);
      this.teslaSynth.volume.value = -13;

      // 8. Laser (激光)
      this.laserSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'fatsawtooth' },
        envelope: { attack: 0.02, decay: 0.12, sustain: 0.3, release: 0.14 },
      }).connect(this.reverb);
      this.laserSynth.volume.value = -15;

      // 9. Pad (圣咏)
      this.padSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.06, decay: 0.35, sustain: 0.35, release: 0.55 },
      }).connect(this.reverb);
      this.padSynth.volume.value = -12;

      // 10. Crystal Chime (冰晶)
      this.chimeSynth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 5.0,
        modulationIndex: 4,
        envelope: { attack: 0.002, decay: 0.38, sustain: 0.02, release: 0.45 },
      }).connect(this.delay);
      this.chimeSynth.volume.value = -12;

      // 11. Gravity Sub-bass (引力井)
      this.subSynth = new Tone.MonoSynth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.04, decay: 0.35, sustain: 0.3, release: 0.4 },
        filterEnvelope: { attack: 0.04, decay: 0.3, sustain: 0.2, baseFrequency: 95, octaves: 1.8 },
      }).connect(this.reverb);
      this.subSynth.volume.value = -7;

      // 12. Poison bubbling lowpass noise (毒雾)
      this.poisonFilter = new Tone.Filter({ frequency: 650, type: 'bandpass', Q: 4.5 }).connect(this.reverb);
      this.poisonSynth = new Tone.NoiseSynth({
        noise: { type: 'pink' },
        envelope: { attack: 0.01, decay: 0.15, sustain: 0.02, release: 0.12 },
      }).connect(this.poisonFilter);
      this.poisonSynth.volume.value = -9;

      // UI synth
      this.uiSynth = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.003, decay: 0.08, sustain: 0, release: 0.06 },
      }).connect(this.sfxGain);
      this.uiSynth.volume.value = -10;

      this.initialized = true;
    } catch {
      // Autoplay blocked until interaction
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain) {
      this.masterGain.gain.rampTo(muted ? 0 : this.masterVolume, 0.03);
    }
  }

  setVolumes(master: number, sfx: number, backing: number): void {
    this.masterVolume = Math.max(0, Math.min(1, master));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    this.backingVolume = Math.max(0, Math.min(1, backing));
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.rampTo(this.masterVolume, 0.03);
    }
    if (this.sfxGain) {
      this.sfxGain.gain.rampTo(this.sfxVolume, 0.03);
    }
    if (this.backingGain) {
      this.backingGain.gain.rampTo(this.backingVolume, 0.03);
    }
  }

  /** Dynamic beat backing groove that thickens with wave intensity */
  onBeatStep(step: number, bar: number, rootNote: string, scale: ScaleType): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();

    try {
      // Kick pattern
      if (step === 0 || step === 8) {
        this.kickSynth?.triggerAttackRelease('C1', '16n', now, 0.52 + this.intensity * 0.2);
      } else if (step === 4 || step === 12) {
        this.kickSynth?.triggerAttackRelease('C1', '32n', now, 0.24 + this.intensity * 0.2);
      } else if (this.intensity > 0.65 && step === 14) {
        this.kickSynth?.triggerAttackRelease('C1', '32n', now, 0.35);
      }

      // Hi-hat ticks
      if (step % 2 === 0 && step % 4 !== 0) {
        this.hihatSynth?.triggerAttackRelease('C6', '32n', now, 0.16 + this.intensity * 0.12);
      } else if (this.intensity > 0.5 && step % 2 === 1) {
        this.hihatSynth?.triggerAttackRelease('C6', '64n', now, 0.08);
      }

      // Bass groove locked to stage scale
      if (step === 0 || step === 10 || (this.intensity > 0.55 && step === 6)) {
        const deg = step === 10 ? 4 : 0;
        const bassNote = getScaleNote(rootNote, scale, deg, 2, bar);
        this.bassSynth?.triggerAttackRelease(bassNote, '8n', now, step === 0 ? 0.5 : 0.3);
      }
    } catch {
      // Ignore timing jitter
    }
  }

  /** Trigger a scale-quantized voice for any of the 12 operators */
  playOperatorSound(
    soundProfile: string,
    note: string,
    isSkill = false,
    rootNote = 'C',
    scale: ScaleType = 'major',
    bar = 0,
    elite = 0,
  ): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();
    const vel = isSkill ? 0.88 : 0.6;

    try {
      switch (soundProfile) {
        case 'snare':
          this.snareNoise?.triggerAttackRelease('16n', now, vel);
          this.snareTone?.triggerAttackRelease(note, '32n', now, vel * 0.8);
          break;

        case 'blade':
          this.bladeSynth?.triggerAttackRelease(note, '16n', now, vel * 0.75);
          this.pluckSynth?.triggerAttackRelease(note, '32n', now, vel * 0.6);
          break;

        case 'hammer':
          this.hammerSynth?.triggerAttackRelease(note, '8n', now, vel * 0.95);
          if (elite > 0 || isSkill) {
            this.snareNoise?.triggerAttackRelease('16n', now, vel * 0.45);
          }
          break;

        case 'bell':
          this.bellSynth?.triggerAttackRelease(note, '8n', now, vel);
          if (elite > 0) {
            const fifth = getScaleNote(rootNote, scale, 4, 3, bar);
            this.bellSynth?.triggerAttackRelease(fifth, '8n', now + 0.02, vel * 0.4);
          }
          break;

        case 'pluck':
          this.pluckSynth?.triggerAttackRelease(note, '16n', now, vel);
          if (elite > 0) {
            const oct = getScaleNote(rootNote, scale, 4, 5, bar);
            this.pluckSynth?.triggerAttackRelease(oct, '32n', now + 0.03, vel * 0.35);
          }
          break;

        case 'mortar':
          this.mortarSynth?.triggerAttackRelease(note, '4n', now, vel);
          this.snareNoise?.triggerAttackRelease('8n', now + 0.01, vel * 0.45);
          break;

        case 'tesla': {
          this.teslaSynth?.triggerAttackRelease(note, '32n', now, vel * 0.85);
          const harmonic = getScaleNote(rootNote, scale, 4, 5, bar);
          this.teslaSynth?.triggerAttackRelease(harmonic, '32n', now + 0.045, vel * 0.55);
          if (isSkill || elite > 0) {
            const top = getScaleNote(rootNote, scale, 6, 5, bar);
            this.teslaSynth?.triggerAttackRelease(top, '32n', now + 0.09, vel * 0.45);
          }
          break;
        }

        case 'laser':
          this.laserSynth?.triggerAttackRelease(note, '16n', now, vel * 0.72);
          break;

        case 'pad': {
          const chord = getScaleChord(rootNote, scale, bar, 4);
          this.padSynth?.triggerAttackRelease(chord, '4n', now, vel * 0.7);
          break;
        }

        case 'chime': {
          this.chimeSynth?.triggerAttackRelease(note, '8n', now, vel * 0.75);
          const sparkle = getScaleNote(rootNote, scale, 2, 6, bar);
          this.chimeSynth?.triggerAttackRelease(sparkle, '16n', now + 0.04, vel * 0.45);
          break;
        }

        case 'sub':
          this.subSynth?.triggerAttackRelease(note, '4n', now, vel * 0.9);
          break;

        case 'poison':
          if (this.poisonFilter) {
            this.poisonFilter.frequency.setValueAtTime(isSkill ? 1100 : 620, now);
            this.poisonFilter.frequency.exponentialRampToValueAtTime(260, now + 0.14);
          }
          this.poisonSynth?.triggerAttackRelease('16n', now, vel * 0.85);
          break;

        default:
          this.pluckSynth?.triggerAttackRelease(note, '16n', now, vel);
          break;
      }
    } catch {
      // Ignore timing jitter
    }
  }

  /** Play a quantized musical fill when an operator unleashes a skill */
  playSkillFill(
    soundProfile: string,
    rootNote: string,
    scale: ScaleType,
    bar: number,
    isPerfect: boolean,
  ): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();
    try {
      const degrees = isPerfect ? [0, 2, 4, 7] : [0, 2, 4];
      const synth = soundProfile === 'chime' ? this.chimeSynth : soundProfile === 'tesla' ? this.teslaSynth : this.pluckSynth;
      degrees.forEach((deg, idx) => {
        const n = getScaleNote(rootNote, scale, deg, 5, bar);
        synth?.triggerAttackRelease(n, '32n', now + idx * 0.055, isPerfect ? 0.85 : 0.65);
      });
    } catch { /* ignore */ }
  }

  playBossPhase2(rootNote: string, newScale: ScaleType): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();
    try {
      this.hammerSynth?.triggerAttackRelease('C1', '2n', now, 1.0);
      const chord = getScaleChord(rootNote, newScale, 0, 3);
      this.laserSynth?.triggerAttackRelease(chord, '2n', now + 0.05, 0.75);
      this.bellSynth?.triggerAttackRelease(getScaleNote(rootNote, newScale, 0, 4, 0), '2n', now + 0.12, 0.85);
    } catch { /* ignore */ }
  }

  playDeploy(): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();
    try {
      this.uiSynth?.triggerAttackRelease('C5', '32n', now, 0.5);
      this.uiSynth?.triggerAttackRelease('G5', '16n', now + 0.05, 0.55);
    } catch { /* ignore */ }
  }

  playRetreat(): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();
    try {
      this.uiSynth?.triggerAttackRelease('G4', '32n', now, 0.45);
      this.uiSynth?.triggerAttackRelease('C4', '16n', now + 0.05, 0.4);
    } catch { /* ignore */ }
  }

  playLeak(): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();
    try {
      this.bassSynth?.triggerAttackRelease('F#2', '8n', now, 0.85);
      this.bassSynth?.triggerAttackRelease('C2', '4n', now + 0.09, 0.9);
    } catch { /* ignore */ }
  }

  playVictory(rootNote: string, scale: ScaleType): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();
    try {
      const chord = getScaleChord(rootNote, scale, 0, 4);
      this.padSynth?.triggerAttackRelease(chord, '2n', now, 0.8);
      const arps = [0, 2, 4, 7];
      arps.forEach((d, idx) => {
        const n = getScaleNote(rootNote, scale, d, 5, 0);
        this.chimeSynth?.triggerAttackRelease(n, '8n', now + idx * 0.09, 0.75);
      });
    } catch { /* ignore */ }
  }

  dispose(): void {
    this.kickSynth?.dispose();
    this.hihatSynth?.dispose();
    this.bassSynth?.dispose();
    this.snareNoise?.dispose();
    this.snareTone?.dispose();
    this.bladeSynth?.dispose();
    this.hammerSynth?.dispose();
    this.bellSynth?.dispose();
    this.pluckSynth?.dispose();
    this.mortarSynth?.dispose();
    this.teslaSynth?.dispose();
    this.laserSynth?.dispose();
    this.padSynth?.dispose();
    this.chimeSynth?.dispose();
    this.subSynth?.dispose();
    this.poisonSynth?.dispose();
    this.poisonFilter?.dispose();
    this.uiSynth?.dispose();
    this.delay?.dispose();
    this.reverb?.dispose();
    this.sfxGain?.dispose();
    this.backingGain?.dispose();
    this.masterGain?.dispose();
    this.limiter?.dispose();
    this.initialized = false;
  }
}
