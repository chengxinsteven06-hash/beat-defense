import * as Tone from 'tone';
import type { ScaleType } from '../types/game';
import { getScaleNote, getScaleChord } from '../core/scales';

/**
 * Web Audio / Tone.js synthesizer engine.
 * Generates all percussion, bass, and operator voices procedurally with zero audio asset files.
 */
export class AudioEngine {
  private initialized = false;
  private muted = false;
  private masterVolume = 0.75;
  private backingVolume = 0.42;
  private sfxVolume = 0.85;

  private limiter: Tone.Limiter | null = null;
  private masterGain: Tone.Gain | null = null;
  private backingGain: Tone.Gain | null = null;
  private sfxGain: Tone.Gain | null = null;
  private reverb: Tone.Reverb | null = null;

  // Backing instruments
  private kickSynth: Tone.MembraneSynth | null = null;
  private hihatSynth: Tone.MetalSynth | null = null;
  private bassSynth: Tone.MonoSynth | null = null;

  // Operator instruments
  private snareNoise: Tone.NoiseSynth | null = null;
  private snareTone: Tone.MembraneSynth | null = null;
  private bellSynth: Tone.PolySynth | null = null;
  private pluckSynth: Tone.PolySynth | null = null;
  private teslaSynth: Tone.PolySynth | null = null;
  private padSynth: Tone.PolySynth | null = null;
  private uiSynth: Tone.Synth | null = null;

  get isInitialized(): boolean {
    return this.initialized;
  }

  get isMuted(): boolean {
    return this.muted;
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
      this.reverb = new Tone.Reverb({ decay: 1.6, wet: 0.22 }).connect(this.sfxGain);

      // Backing percussion + bass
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
        envelope: { attack: 0.01, decay: 0.18, sustain: 0.2, release: 0.25 },
        filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.2, baseFrequency: 170, octaves: 2 },
      }).connect(this.backingGain);
      this.bassSynth.volume.value = -11;

      // Operator: Snare (鼓手·迅)
      this.snareNoise = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.04 },
      }).connect(this.sfxGain);
      this.snareNoise.volume.value = -10;

      this.snareTone = new Tone.MembraneSynth({
        pitchDecay: 0.02,
        octaves: 2,
        envelope: { attack: 0.001, decay: 0.08, sustain: 0, release: 0.05 },
      }).connect(this.sfxGain);
      this.snareTone.volume.value = -8;

      // Operator: Heavy Bell (磐石)
      this.bellSynth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 3.5,
        modulationIndex: 10,
        envelope: { attack: 0.004, decay: 0.45, sustain: 0.05, release: 0.5 },
      }).connect(this.reverb);
      this.bellSynth.volume.value = -10;

      // Operator: Plucked Bowstring (鹰眼)
      this.pluckSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.002, decay: 0.14, sustain: 0.02, release: 0.12 },
      }).connect(this.reverb);
      this.pluckSynth.volume.value = -9;

      // Operator: Tesla Electric Arpeggio (特斯拉)
      this.teslaSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.003, decay: 0.12, sustain: 0.05, release: 0.18 },
      }).connect(this.reverb);
      this.teslaSynth.volume.value = -13;

      // Soft Pad for chords / victory
      this.padSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.08, decay: 0.35, sustain: 0.4, release: 0.6 },
      }).connect(this.reverb);
      this.padSynth.volume.value = -13;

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

  /** Play subtle beat groove aligned to the stage scale */
  onBeatStep(step: number, bar: number, rootNote: string, scale: ScaleType): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();

    try {
      if (step === 0 || step === 8) {
        this.kickSynth?.triggerAttackRelease('C1', '16n', now, 0.55);
      } else if (step === 4 || step === 12) {
        this.kickSynth?.triggerAttackRelease('C1', '32n', now, 0.25);
      }

      if (step % 2 === 0 && step % 4 !== 0) {
        this.hihatSynth?.triggerAttackRelease('C6', '32n', now, 0.18);
      }

      if (step === 0 || step === 10) {
        const bassNote = getScaleNote(rootNote, scale, 0, 2, bar);
        this.bassSynth?.triggerAttackRelease(bassNote, '8n', now, step === 0 ? 0.48 : 0.28);
      }
    } catch {
      // Ignore timing jitter
    }
  }

  /** Trigger a scale-quantized operator attack voice */
  playOperatorSound(
    soundProfile: string,
    note: string,
    isSkill = false,
    rootNote = 'C',
    scale: ScaleType = 'major',
    bar = 0,
  ): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();
    const vel = isSkill ? 0.88 : 0.62;

    try {
      switch (soundProfile) {
        case 'snare':
          this.snareNoise?.triggerAttackRelease('16n', now, vel);
          this.snareTone?.triggerAttackRelease(note, '32n', now, vel * 0.8);
          break;
        case 'bell':
          this.bellSynth?.triggerAttackRelease(note, '8n', now, vel);
          break;
        case 'pluck':
          this.pluckSynth?.triggerAttackRelease(note, '16n', now, vel);
          break;
        case 'tesla': {
          this.teslaSynth?.triggerAttackRelease(note, '32n', now, vel * 0.85);
          const harmonic = getScaleNote(rootNote, scale, 4, 5, bar);
          this.teslaSynth?.triggerAttackRelease(harmonic, '32n', now + 0.045, vel * 0.55);
          break;
        }
        default:
          this.pluckSynth?.triggerAttackRelease(note, '16n', now, vel);
          break;
      }
    } catch {
      // Ignore timing jitter
    }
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
      this.bassSynth?.triggerAttackRelease('F#2', '8n', now, 0.8);
      this.bassSynth?.triggerAttackRelease('C2', '4n', now + 0.09, 0.85);
    } catch { /* ignore */ }
  }

  playVictory(rootNote: string, scale: ScaleType): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();
    try {
      const chord = getScaleChord(rootNote, scale, 0, 4);
      this.padSynth?.triggerAttackRelease(chord, '2n', now, 0.75);
      const top = getScaleNote(rootNote, scale, 0, 5, 0);
      this.pluckSynth?.triggerAttackRelease(top, '4n', now + 0.12, 0.8);
    } catch { /* ignore */ }
  }

  dispose(): void {
    this.kickSynth?.dispose();
    this.hihatSynth?.dispose();
    this.bassSynth?.dispose();
    this.snareNoise?.dispose();
    this.snareTone?.dispose();
    this.bellSynth?.dispose();
    this.pluckSynth?.dispose();
    this.teslaSynth?.dispose();
    this.padSynth?.dispose();
    this.uiSynth?.dispose();
    this.reverb?.dispose();
    this.sfxGain?.dispose();
    this.backingGain?.dispose();
    this.masterGain?.dispose();
    this.limiter?.dispose();
    this.initialized = false;
  }
}
