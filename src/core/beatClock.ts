/**
 * Deterministic BeatClock driven by delta time (or synced frame ticks).
 * Tracks 16th-note steps (4 steps per quarter beat, 16 steps per 4/4 bar).
 * Provides accurate beat-phase calculation for "PERFECT" on-beat skill timing.
 */
export interface BeatTickInfo {
  /** 0..15 within current bar */
  step: number;
  /** Quarter-note beat index since start (0, 1, 2, ...) */
  beat: number;
  /** 4/4 bar index since start */
  bar: number;
  /** Total 16th-note steps elapsed since start */
  totalSteps: number;
  /** True on step 0 of every bar */
  isDownbeat: boolean;
  /** True on every quarter note (steps 0, 4, 8, 12) */
  isQuarter: boolean;
}

export class BeatClock {
  private _bpm: number;
  private _speedMultiplier = 1;
  private _paused = false;
  private _elapsedSeconds = 0;
  private _stepAccumulator = 0;
  private _totalSteps = 0;

  constructor(bpm = 110) {
    this._bpm = Math.max(40, Math.min(260, bpm));
  }

  get bpm(): number {
    return this._bpm;
  }

  set bpm(value: number) {
    this._bpm = Math.max(40, Math.min(260, value));
  }

  get speedMultiplier(): number {
    return this._speedMultiplier;
  }

  set speedMultiplier(value: number) {
    this._speedMultiplier = Math.max(0.25, Math.min(4, value));
  }

  get paused(): boolean {
    return this._paused;
  }

  set paused(value: boolean) {
    this._paused = value;
  }

  get totalSteps(): number {
    return this._totalSteps;
  }

  get currentStep(): number {
    return this._totalSteps % 16;
  }

  get currentBeat(): number {
    return Math.floor(this._totalSteps / 4);
  }

  get currentBar(): number {
    return Math.floor(this._totalSteps / 16);
  }

  /** Continuous beat count including fractional part */
  get exactBeats(): number {
    return (this._totalSteps + this.stepPhase) / 4;
  }

  /** Duration of one 16th-note step in seconds (at 1x speed) */
  get stepDurationSeconds(): number {
    return 60 / this._bpm / 4;
  }

  /** Duration of one quarter-note beat in seconds (at 1x speed) */
  get beatDurationSeconds(): number {
    return 60 / this._bpm;
  }

  /** Progress within current 16th-note step [0, 1) */
  get stepPhase(): number {
    return Math.min(0.9999, this._stepAccumulator / this.stepDurationSeconds);
  }

  /** Progress within current quarter-note beat [0, 1) */
  get beatPhase(): number {
    const subStep = this._totalSteps % 4;
    return (subStep + this.stepPhase) / 4;
  }

  get elapsedSeconds(): number {
    return this._elapsedSeconds;
  }

  /**
   * Returns distance [0, 0.5] to the nearest quarter-note beat.
   * Values <= 0.18 qualify as "PERFECT" on-beat timing.
   */
  getDistanceToBeat(): number {
    const phase = this.beatPhase;
    return Math.min(phase, 1 - phase);
  }

  isOnBeatWindow(tolerance = 0.2): boolean {
    return this.getDistanceToBeat() <= tolerance;
  }

  reset(bpm?: number): void {
    if (bpm !== undefined) {
      this.bpm = bpm;
    }
    this._elapsedSeconds = 0;
    this._stepAccumulator = 0;
    this._totalSteps = 0;
    this._paused = false;
  }

  /**
   * Advance clock by real-time delta seconds.
   * Returns all 16th-note step ticks crossed during this frame.
   */
  update(dtSeconds: number): { scaledBeats: number; ticks: BeatTickInfo[] } {
    if (this._paused || dtSeconds <= 0) {
      return { scaledBeats: 0, ticks: [] };
    }

    // Clamp dt to avoid huge jumps when tab resumes
    const clampedDt = Math.min(dtSeconds, 0.1) * this._speedMultiplier;
    this._elapsedSeconds += clampedDt;
    this._stepAccumulator += clampedDt;

    const stepDur = this.stepDurationSeconds;
    const ticks: BeatTickInfo[] = [];

    while (this._stepAccumulator >= stepDur) {
      this._stepAccumulator -= stepDur;
      const step = this._totalSteps % 16;
      const beat = Math.floor(this._totalSteps / 4);
      const bar = Math.floor(this._totalSteps / 16);
      ticks.push({
        step,
        beat,
        bar,
        totalSteps: this._totalSteps,
        isDownbeat: step === 0,
        isQuarter: step % 4 === 0,
      });
      this._totalSteps += 1;
    }

    const scaledBeats = clampedDt / this.beatDurationSeconds;
    return { scaledBeats, ticks };
  }
}
