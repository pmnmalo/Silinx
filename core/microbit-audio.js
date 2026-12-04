// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit's sounds (#7098): the `audio` module's built-in sounds (Sound.GIGGLE…, CODAL's sound expressions,
// core/microbit-sounds.js) and sound effects (MicroPython's audio.SoundEffect), as the tones its speaker plays one after
// another. An expression is CODAL's (SoundExpressions::parseSoundExpression): effects of 72 digits, comma separated, each
// its waveform, volume (0 to 1023), frequency, duration (ms), shape, end frequency, end volume, steps, fx and its
// parameters, then their randomness. An effect sweeps its frequency from its start to its end over its duration along
// its shape, and its volume from its start to its end. The speaker's model is a tone (Hz) at a time, so an effect becomes
// a tone each 10 ms, silent where its volume is 0. What is approximated: the shapes' curves (CODAL's synthesizer's
// effects are not copied: linear as it is, the others' Silinx's curves of the same sense) and its arpeggios (its scale's
// notes up or down from its start, one a step); not modelled: the randomness (each value its base), the waveform and the
// fx (tremolo, vibrato, warble): the speaker says a tone, not a waveform.
//
// Isomorphic ES module, no DOM; its import the built-in sounds' data.
import { BUILTIN_SOUNDS } from './microbit-sounds.js';

/** MicroPython's SoundEffect constants (the micro:bit port's, CODAL's numbers). */
export const WAVEFORMS = { SINE: 0, SAWTOOTH: 1, TRIANGLE: 2, SQUARE: 3, NOISE: 4 };
export const SHAPES = { LINEAR: 1, CURVE: 2, LOG: 18 };
export const FXS = { NONE: 0, VIBRATO: 1, TREMOLO: 2, WARBLE: 3 };
/** A SoundEffect's defaults, as MicroPython's. */
export const EFFECT_DEFAULTS = { freq_start: 500, freq_end: 2500, duration: 500, vol_start: 255, vol_end: 0, waveform: WAVEFORMS.SQUARE, fx: FXS.NONE, shape: SHAPES.LOG };
/** The built-in sounds' names, as Sound's attributes (lower case). */
export const SOUND_NAMES = Object.keys(BUILTIN_SOUNDS);
/** A step's time (ms). */
export const STEP_MS = 10;

// (CODAL's arpeggios' scales, shapes 8 to 17 by pairs, up then down: their semitones in an octave)
const SCALES = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10], [0, 3, 6, 9], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 2, 4, 6, 8, 10]];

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

// (the frequency at `t`, 0 to 1, of the effect `e` along its shape)
function frequencyAt(e, t) {
  const f0 = e.frequency, f1 = e.endFrequency;
  if (e.shape >= 8 && e.shape <= 17) {
    const scale = SCALES[(e.shape - 8) >> 1], up = e.shape % 2 === 0, notes = Math.max(1, Math.min(e.steps || 1, Math.floor(e.duration / STEP_MS) || 1));
    const k = Math.min(notes - 1, Math.floor(t * notes)), semis = scale[k % scale.length] + 12 * Math.floor(k / scale.length);
    return f0 * 2 ** ((up ? semis : -semis) / 12);
  }
  const a = e.shape === 1 ? t : e.shape === 2 ? Math.sin(t * Math.PI / 2) : e.shape === 5 ? (2 ** (4 * t) - 1) / 15
    : e.shape === 6 ? 1 - (2 ** (4 * (1 - t)) - 1) / 15 : e.shape === 18 ? Math.log10(1 + 99 * t) / 2 : 0;
  return f0 + (f1 - f0) * a;
}

/** Effects' tones: [hz, ms] one after another (a tone each STEP_MS, the same tones joined; 0 where the volume is 0). */
export function effectsSteps(effects) {
  const steps = [];
  const put = (hz, ms) => { if (steps.length && steps[steps.length - 1][0] === hz) steps[steps.length - 1][1] += ms; else steps.push([hz, ms]); };
  for (const e of effects) {
    const n = Math.ceil(e.duration / STEP_MS);
    for (let i = 0; i < n; i++) {
      const t = i / n, vol = e.volume + (e.endVolume - e.volume) * t;
      put(vol > 0 ? Math.max(0, Math.round(frequencyAt(e, t))) : 0, Math.min(STEP_MS, e.duration - i * STEP_MS));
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
