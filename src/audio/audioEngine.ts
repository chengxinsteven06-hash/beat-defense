import * as Tone from 'tone';
import type { ScaleType } from '../types/game';
import { getScaleNote } from '../core/scales';

/**
 * Web Audio / Tone.js synthesizer engine.
 * Generates all percussion, bass, and operator voices procedurally with zero audio asset files.
 */
export class AudioEngine {
  private initialized = false;
  private muted = false;
  private masterVolume = 0.75;
  private backingVolume = 0.45;
  private sfxVolume = 0.85;

  private masterGain: Tone.Gain | null = null;
  private limiter: Tone.Limiter | null = null;
  private backingGain: Tone.Gain | null = null;
  private kickSynth: Tone.MembraneSynth | null = null;
  private hihatSynth: Tone.MetalSynth | null = null;
  private bassSynth: Tone.MonoSynth | null = null;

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

      this.kickSynth = new Tone.MembraneSynth({
        pitchDecay: 0.04,
        octaves: 5,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.002, decay: 0.22, sustain: 0.01, release: 0.2 },
      }).connect(this.backingGain);

      this.hihatSynth = new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: 0.045, release: 0.01 },
        harmonicity: 5.1,
        modulationIndex: 32,
        resonance: 4200,
        octaves: 1.5,
      }).connect(this.backingGain);
      this.hihatSynth.volume.value = -16;

      this.bassSynth = new Tone.MonoSynth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.01, decay: 0.18, sustain: 0.2, release: 0.25 },
        filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.2, baseFrequency: 180, octaves: 2 },
      }).connect(this.backingGain);
      this.bassSynth.volume.value = -10;

      this.initialized = true;
    } catch {
      // Headless or browser autoplay blocked until next click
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
    if (this.backingGain) {
      this.backingGain.gain.rampTo(this.backingVolume, 0.03);
    }
  }

  /** Play subtle beat groove aligned to the stage scale */
  onBeatStep(step: number, bar: number, rootNote: string, scale: ScaleType): void {
    if (!this.initialized || this.muted) return;
    const now = Tone.now();

    try {
      // Quarter-note pulse kick on 0, 8 (and light on 4, 12)
      if (step === 0 || step === 8) {
        this.kickSynth?.triggerAttackRelease('C1', '16n', now, 0.55);
      } else if (step === 4 || step === 12) {
        this.kickSynth?.triggerAttackRelease('C1', '32n', now, 0.28);
      }

      // Soft hihat tick on off-beat 8ths
      if (step % 2 === 0 && step % 4 !== 0) {
        this.hihatSynth?.triggerAttackRelease('C6', '32n', now, 0.2);
      }

      // Root bass pulse on bar downbeat
      if (step === 0 || step === 10) {
        const bassNote = getScaleNote(rootNote, scale, 0, 2, bar);
        this.bassSynth?.triggerAttackRelease(bassNote, '8n', now, step === 0 ? 0.5 : 0.3);
      }
    } catch {
      // Ignore Web Audio timing edge cases during tab switch
    }
  }

  dispose(): void {
    this.kickSynth?.dispose();
    this.hihatSynth?.dispose();
    this.bassSynth?.dispose();
    this.backingGain?.dispose();
    this.masterGain?.dispose();
    this.limiter?.dispose();
    this.initialized = false;
  }
}
