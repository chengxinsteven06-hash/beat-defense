import type { ScaleType } from '../types/game';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export const SCALE_INTERVALS: Record<ScaleType, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  pentatonic: [0, 2, 4, 7, 9],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};

export const SCALE_LABELS: Record<ScaleType, { name: string; mood: string }> = {
  major: { name: '大调 Major', mood: '明朗、昂扬' },
  minor: { name: '小调 Minor', mood: '深沉、紧迫' },
  dorian: { name: '多利亚 Dorian', mood: '神秘、律动' },
  pentatonic: { name: '五声 Pentatonic', mood: '东方、空灵' },
  phrygian: { name: '弗里吉亚 Phrygian', mood: '异域、压迫' },
};

/** 4-bar chord degree progressions (root degree index in the scale) */
export const SCALE_PROGRESSIONS: Record<ScaleType, number[]> = {
  major: [0, 4, 5, 3],      // I - V - vi - IV
  minor: [0, 5, 2, 6],      // i - VI - III - VII
  dorian: [0, 3, 0, 6],     // i - IV - i - VII
  pentatonic: [0, 3, 4, 2], // I - V - VI - IV-ish
  phrygian: [0, 1, 0, 6],   // i - II - i - vii
};

export function rootNoteToSemitone(rootNote: string): number {
  const idx = NOTE_NAMES.indexOf(rootNote as (typeof NOTE_NAMES)[number]);
  return idx >= 0 ? idx : 0;
}

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(24, Math.min(108, Math.round(midi)));
  const note = NOTE_NAMES[clamped % 12];
  const octave = Math.floor(clamped / 12) - 1;
  return `${note}${octave}`;
}

/**
 * Quantize a scale degree + octave into a concrete Tone.js note string (e.g. "D4").
 * Automatically shifts smoothly with the current bar's chord root so everything stays musical.
 */
export function getScaleNote(
  rootNote: string,
  scale: ScaleType,
  degree: number,
  octave: number,
  barOffset = 0,
): string {
  const intervals = SCALE_INTERVALS[scale];
  const rootSemi = rootNoteToSemitone(rootNote);
  const progression = SCALE_PROGRESSIONS[scale];
  const chordShift = progression[((barOffset % progression.length) + progression.length) % progression.length];
  const totalDegree = degree + chordShift;
  const octaveShift = Math.floor(totalDegree / intervals.length);
  const degreeInScale = ((totalDegree % intervals.length) + intervals.length) % intervals.length;
  const midi = (octave + 1 + octaveShift) * 12 + rootSemi + intervals[degreeInScale];
  return midiToNoteName(midi);
}

/** Return a 3-note triad chord in the current scale for pad/chord towers */
export function getScaleChord(
  rootNote: string,
  scale: ScaleType,
  barIndex: number,
  octave = 3,
): string[] {
  return [
    getScaleNote(rootNote, scale, 0, octave, barIndex),
    getScaleNote(rootNote, scale, 2, octave, barIndex),
    getScaleNote(rootNote, scale, 4, octave, barIndex),
  ];
}
