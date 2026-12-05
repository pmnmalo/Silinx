// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit's sounds (#7098): the `audio` module's built-in sounds (Sound.GIGGLE…, CODAL's sound expressions,
// core/microbit-sounds.js) and sound effects (MicroPython's audio.SoundEffect), as the tones its speaker plays one after
// another. An expression is CODAL's (SoundExpressions::parseSoundExpression): effects of 72 digits, comma separated, each
// its waveform, volume (0 to 1023), frequency, duration (ms), shape, end frequency, end volume, steps, fx and its
// parameters, then their randomness. An effect is played as CODAL's synthesizer plays it (#7187): its shape's
// interpolation (linear, curve, exponential rising and falling, logarithmic, the arpeggios up or down their progression)
// gives its frequency at each of its steps, and its volume ramps from its start to its end in 36 steps, each step at its
// sample (44.1 kHz) as SoundEmojiSynthesizer::fillOutputBuffer starts it. The speaker's model is a tone (Hz) at a time, in
// whole ms: a step's frequency as its samples sound (a frequency past half the sample rate folds back, as sampled), silent
// where its volume is 0. Not modelled: the randomness (each value its base), the waveform and the fx (tremolo, vibrato,
// warble): the speaker says a tone, not a waveform.
//
// The interpolations, the progressions and the steps' timing are ported from CODAL (MIT: Copyright (c) 2017 and 2020
// Lancaster University; THIRD-PARTY-NOTICES.md): codal-microbit-v2's source/SoundSynthesizerEffects.cpp,
// source/SoundEmojiSynthesizer.cpp and source/SoundExpressions.cpp at the commit PINNED names, their algorithms only.
//
// Isomorphic ES module, no DOM; its import the built-in sounds' data.
import { BUILTIN_SOUNDS } from './microbit-sounds.js';

/** CODAL's synthesizer the effects are ported from (scripts/check-pins.mjs, #5649): behind only when its files changed. */
export const PINNED = [{ kind: 'commit', name: 'CODAL\'s sound synthesizer (the micro:bit\'s audio, codal-microbit-v2)', repo: 'lancaster-university/codal-microbit-v2',
  commit: 'c849b8688144b44afe82406a21bbf5a374626249', watch: ['source/SoundSynthesizerEffects.cpp', 'source/SoundEmojiSynthesizer.cpp', 'source/SoundExpressions.cpp'],
  update: 'compare the interpolations, the progressions and the steps\' timing of the new commit\'s files with core/microbit-audio.js\'s port' }];

/** MicroPython's SoundEffect constants (the micro:bit port's, CODAL's numbers). */
export const WAVEFORMS = { SINE: 0, SAWTOOTH: 1, TRIANGLE: 2, SQUARE: 3, NOISE: 4 };
export const SHAPES = { LINEAR: 1, CURVE: 2, LOG: 18 };
export const FXS = { NONE: 0, VIBRATO: 1, TREMOLO: 2, WARBLE: 3 };
/** A SoundEffect's defaults, as MicroPython's. */
export const EFFECT_DEFAULTS = { freq_start: 500, freq_end: 2500, duration: 500, vol_start: 255, vol_end: 0, waveform: WAVEFORMS.SQUARE, fx: FXS.NONE, shape: SHAPES.LOG };
/** The built-in sounds' names, as Sound's attributes (lower case). */
export const SOUND_NAMES = Object.keys(BUILTIN_SOUNDS);
/** The synthesizer's sample rate (Hz), its volume ramp's steps (CODAL's EMOJI_SYNTHESIZER_SAMPLE_RATE, SoundExpressions'). */
export const SAMPLE_RATE = 44100;
const VOLUME_STEPS = 36;
const f32 = Math.fround;
/** CODAL's chromatic intervals (MusicalIntervals::chromaticInterval as built: JUST_SCALE not set) and its progressions
 *  (MusicalProgressions): the arpeggios' (shapes 8 to 17 by pairs, up then down) major, minor, diminished, chromatic and
 *  whole tone. */
const CHROMATIC = [1.000000, 1.0417, 1.1250, 1.2000, 1.2500, 1.3333, 1.4063, 1.5000, 1.6000, 1.6667, 1.8000, 1.8750].map(f32);
const of = (...k) => k.map(i => CHROMATIC[i]);
export const PROGRESSIONS = { majorScale: of(0, 2, 4, 5, 7, 9, 11), minorScale: of(0, 2, 3, 5, 7, 8, 10), diminished: of(0, 3, 6, 9), chromatic: CHROMATIC,
  wholeTone: of(0, 2, 4, 6, 8, 10) };
const ARPEGGIOS = [PROGRESSIONS.majorScale, PROGRESSIONS.minorScale, PROGRESSIONS.diminished, PROGRESSIONS.chromatic, PROGRESSIONS.wholeTone];

/** One effect of an expression (72 digits): its fields, or null when it is not one (as CODAL refuses it). */
export function parseEffect(text) {
  if (!/^\d{72}$/.test(text)) return null;
  const n = (at, k) => Number(text.slice(at, at + k));
  return { wave: n(0, 1), volume: n(1, 4), frequency: n(5, 4), duration: n(9, 4), shape: n(13, 2), endFrequency: n(18, 4), endVolume: n(26, 4),
    steps: n(30, 4), fx: n(34, 2), fxParam: n(36, 4), fxnSteps: n(40, 4) };
}

/** An expression's effects (as CODAL's play: all or none, its length 72 a effect and a comma between them). */
export function parseExpression(text) {
  const parts = String(text).split(',');
  const effects = parts.map(parseEffect);
  return effects.every(Boolean) ? effects : [];
}

/** A SoundEffect's fields (MicroPython's names and ranges, its volumes 0 to 255) as an expression's effect. */
export function effectOf(e) {
  const f = { ...EFFECT_DEFAULTS, ...e };
  return { wave: f.waveform, volume: Math.round(f.vol_start * 1023 / 255), frequency: f.freq_start, duration: f.duration, shape: f.shape,
    endFrequency: f.freq_end, endVolume: Math.round(f.vol_end * 1023 / 255), steps: 128, fx: f.fx, fxParam: 0, fxnSteps: 0 };
}

// (a note of a progression, calculateFrequencyFromProgression: its offset's octave and interval above the root)
const noteOf = (root, prog, offset) => f32(f32(root * 2 ** Math.trunc(offset / prog.length)) * prog[offset % prog.length]);

/** The frequency the effect `e`'s shape gives at its step `k` (of its steps, at least 1), as CODAL's interpolation sets it;
 *  its start frequency for a shape that has none (0, or a number CODAL does not know). */
export function shapeFrequency(e, k) {
  const f = e.frequency, end = e.endFrequency, steps = Math.max(1, e.steps);
  switch (e.shape) {
    case 1: return f32(f + f32(f32((end - f) / steps) * k));
    case 2: return f32(f32(Math.sin(f32(f32(k * f32(3.14159)) / 180)) * (end - f)) + f);
    case 5: return f32(f + f32(Math.sin(f32(f32(0.01745329) * k)) * end));
    case 6: return f32(f + f32(Math.cos(f32(f32(0.01745329) * k)) * end));
    case 18: return Math.max(0, f32(f + f32(f32(Math.log10(k === 0 ? 1 : k) * (end - f)) / f32(1.95))));
    default:
      if (e.shape >= 8 && e.shape <= 17) {
        const prog = ARPEGGIOS[(e.shape - 8) >> 1];
        return noteOf(f, prog, e.shape % 2 === 0 ? k : steps - k - 1);
      }
      return f;
  }
}

/** A frequency as the synthesizer's samples sound it (Hz, whole): its step through the waveform each sample (in float, as
 *  CODAL's), folded back past half the sample rate; 0 when it is not a number. */
export function soundedFrequency(hz) {
  const skip = f32(f32(1024 * Math.abs(hz)) / SAMPLE_RATE);
  if (!Number.isFinite(skip)) return 0;
  const x = (skip * SAMPLE_RATE / 1024) % SAMPLE_RATE;
  return Math.round(Math.min(x, SAMPLE_RATE - x));
}

/** An effect's parts as CODAL's synthesizer plays them: [samples, Hz] one after another, its frequency's steps (at 0 and
 *  each step's share of its samples, the last step's at its end, unheard) and its volume's (0 silent) as
 *  SoundEmojiSynthesizer::fillOutputBuffer calls them. */
export function effectSamples(e) {
  const n = Math.trunc(f32(SAMPLE_RATE * f32(e.duration / 1000)));
  const steps = [Math.max(1, e.steps), VOLUME_STEPS], per = steps.map(s => f32(n / s)), step = [0, 0];
  const stepEnd = i => step[i] === steps[i] - 1 ? n : Math.trunc(f32(per[i] * step[i]));
  const v0 = f32(Math.min(1023, Math.max(0, e.volume)) / 1023), v1 = f32(Math.min(1023, Math.max(0, e.endVolume)) / 1023);
  const parts = [];
  let written = 0, hz = e.frequency, vol = v0;
  while (written < n) {
    const ends = [stepEnd(0), stepEnd(1)], to = Math.min(...ends);
    if (to > written) { parts.push([to - written, vol > 0 ? soundedFrequency(hz) : 0]); written = to; }
    if (written === ends[0] && step[0] < steps[0]) hz = shapeFrequency(e, step[0]++);
    if (written === ends[1] && step[1] < steps[1]) vol = f32(v0 + f32(step[1]++ * f32(f32(v1 - v0) / VOLUME_STEPS)));
  }
  return parts;
}

/** Effects' tones: [hz, ms] one after another (CODAL's steps, their samples' times rounded to the ms from the first, the
 *  same tones joined, those under a ms gone; 0 where the volume is 0). */
export function effectsSteps(effects) {
  const steps = [];
  let at = 0, ms = 0;
  for (const e of effects) {
    for (const [k, hz] of effectSamples(e)) {
      at += k;
      const to = Math.round(at * 1000 / SAMPLE_RATE), len = to - ms;
      ms = to;
      if (!len) continue;
      if (steps.length && steps[steps.length - 1][0] === hz) steps[steps.length - 1][1] += len; else steps.push([hz, len]);
    }
  }
  return steps;
}

/** What `audio.play` plays, by its bridge's spec: a built-in sound's name, an expression, or a SoundEffect's fields as
 *  "freq_start,freq_end,duration,vol_start,vol_end,waveform,fx,shape" (several joined by ';'). Its tones as
 *  "hz,ms;hz,ms…" ('' none). */
export function soundSteps(spec) {
  const s = String(spec);
  const fields = x => { const [freq_start, freq_end, duration, vol_start, vol_end, waveform, fx, shape] = x.split(',').map(Number); return effectOf({ freq_start, freq_end, duration, vol_start, vol_end, waveform, fx, shape }); };
  const effects = Object.hasOwn(BUILTIN_SOUNDS, s) ? parseExpression(BUILTIN_SOUNDS[s]) : /^\d{72}(,\d{72})*$/.test(s) ? parseExpression(s) : s.split(';').filter(Boolean).map(fields);
  return effectsSteps(effects).map(([hz, ms]) => `${hz},${ms}`).join(';');
}
