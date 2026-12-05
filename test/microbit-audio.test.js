// The micro:bit's audio (#7098, core/microbit-audio.js, core/microbit-sounds.js, core/microbit-python-audio.js): CODAL's
// sound expressions read (their fields at CODAL's offsets, read here again by a pattern of their own), the ten built-in
// sounds, an effect's tones as CODAL's synthesizer plays them (#7187: its shapes' interpolations, its arpeggios'
// progressions, its steps' samples, its volume ramp; the built-in sounds against a reference of their own); a program's
// Sound and SoundEffect (repr, defaults, constants, copy, the ranges), audio.play on the speaker (the tones its node
// says, their times, wait=False and is_playing, stop, pin=None), the sound playing on the emulated board. Each run
// asserts no warnings.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/system-run.js';
import { engineOf } from '../core/system-contract.js';
import { parseEffect, parseExpression, effectsSteps, effectOf, soundSteps, shapeFrequency, soundedFrequency, effectSamples, SOUND_NAMES, SHAPES, SAMPLE_RATE, PROGRESSIONS, PINNED as SYNTH_PINNED } from '../core/microbit-audio.js';
import { BUILTIN_SOUNDS, PINNED } from '../core/microbit-sounds.js';
import { microbitState } from '../core/system-emu-microbit.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

// (the reference: CODAL's layout, its comments' offsets, as one pattern: wave 1, volume 4, frequency 4, duration 4, shape
// 2, 3 unused, end frequency 4, 4 unused, end volume 4, steps 4, fx 2, its parameter 4, its steps 4, 28 of randomness)
const LAYOUT = /^(\d)(\d{4})(\d{4})(\d{4})(\d{2})\d{3}(\d{4})\d{4}(\d{4})(\d{4})(\d{2})(\d{4})(\d{4})\d{28}$/;
const reference = text => { const m = LAYOUT.exec(text).slice(1).map(Number); return { wave: m[0], volume: m[1], frequency: m[2], duration: m[3], shape: m[4], endFrequency: m[5], endVolume: m[6], steps: m[7], fx: m[8], fxParam: m[9], fxnSteps: m[10] }; };

test('#7098 CODAL\'s expressions read: the ten built-in sounds, each effect\'s fields at CODAL\'s offsets; a wrong one refused', () => {
  assert.deepEqual(SOUND_NAMES, ['giggle', 'happy', 'hello', 'mysterious', 'sad', 'slide', 'soaring', 'spring', 'twinkle', 'yawn']);
  for (const [name, text] of Object.entries(BUILTIN_SOUNDS)) {
    const parts = text.split(','), effects = parseExpression(text);
    assert.equal(effects.length, parts.length, name);
    parts.forEach((p, i) => assert.deepEqual(effects[i], reference(p), `${name}[${i}]`));
  }
  // (giggle's first effect, read by hand: a sine at full volume, 988 Hz for 190 ms, a major scale up, a vibrato)
  assert.deepEqual(parseEffect(BUILTIN_SOUNDS.giggle.slice(0, 72)), { wave: 0, volume: 1023, frequency: 988, duration: 190, shape: 8, endFrequency: 440, endVolume: 1023, steps: 16, fx: 1, fxParam: 33, fxnSteps: 24 });
  assert.equal(PINNED[0].commit, 'c849b8688144b44afe82406a21bbf5a374626249');
  // (all or none, as CODAL plays it: a short effect, a letter, no comma between them)
  const one = BUILTIN_SOUNDS.twinkle;
  assert.deepEqual([parseExpression(one.slice(1)), parseExpression(`${one},x${one.slice(1)}`), parseExpression(one + one).length, parseEffect('12')], [[], [], 0, null]);
});

// (the reference, #7187: CODAL's synthesizer's formulas in doubles, at a sample: its shape's step k the last whose share
// of the samples, k * n / steps, has begun (none with one step, the last step unheard); its volume's of 36 the same way;
// the frequency folded back past half the sample rate. CODAL's chromatic intervals as its source writes them, by semitone)
const RATIOS = [1, 1.0417, 1.125, 1.2, 1.25, 1.3333, 1.4063, 1.5, 1.6, 1.6667, 1.8, 1.875];
const SCALES = [[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10], [0, 3, 6, 9], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [0, 2, 4, 6, 8, 10]];
function refHz(e, k) {
  const f = e.frequency, end = e.endFrequency, steps = Math.max(1, e.steps);
  if (e.shape >= 8 && e.shape <= 17) {
    const scale = SCALES[(e.shape - 8) >> 1], o = e.shape % 2 ? steps - 1 - k : k;
    return f * 2 ** Math.floor(o / scale.length) * RATIOS[scale[o % scale.length]];
  }
  return { 1: f + (end - f) * k / steps, 2: f + (end - f) * Math.sin(k * 3.14159 / 180), 5: f + end * Math.sin(k * 0.01745329), 6: f + end * Math.cos(k * 0.01745329),
    18: Math.max(0, f + Math.log10(Math.max(k, 1)) * (end - f) / 1.95) }[e.shape] ?? f;
}
const fold = hz => { const x = Math.abs(hz) % 44100; return Math.round(Math.min(x, 44100 - x)); };
function refAt(e, i) {
  const n = Math.floor(44100 * e.duration / 1000), steps = Math.max(1, e.steps);
  const vol = e.volume + Math.min(34, Math.floor(i * 36 / n)) * (e.endVolume - e.volume) / 36;
  return vol > 0 ? fold(steps === 1 ? e.frequency : refHz(e, Math.min(steps - 2, Math.floor(i * steps / n)))) : 0;
}
// (a sound's tone each ms, at its middle: the reference's, and ours)
function refTones(effects) {
  const out = [], spans = effects.map(e => Math.floor(44100 * e.duration / 1000));
  const total = Math.round(spans.reduce((a, x) => a + x, 0) / 44.1);
  for (let m = 0; m < total; m++) {
    let i = Math.floor((m + 0.5) * 44.1), j = 0;
    while (j < spans.length - 1 && i >= spans[j]) i -= spans[j++];
    out.push(refAt(effects[j], Math.min(i, spans[j] - 1)));
  }
  return out;
}
const perMs = steps => steps.flatMap(([hz, ms]) => Array(ms).fill(hz));

test('#7187 CODAL\'s shapes: linear, curve, exponential rising and falling, logarithmic, each step\'s frequency; its arpeggios\' progressions', () => {
  assert.equal(SYNTH_PINNED[0].commit, 'c849b8688144b44afe82406a21bbf5a374626249');
  assert.deepEqual(SYNTH_PINNED[0].watch, ['source/SoundSynthesizerEffects.cpp', 'source/SoundEmojiSynthesizer.cpp', 'source/SoundExpressions.cpp']);
  const e = shape => ({ frequency: 1000, endFrequency: 2000, steps: 128, shape });
  // (by hand: linear 1000 + 1000 k / 128; the curve's sine of k degrees, at 90 the end, past it back down; exponential
  // rising and falling add the end frequency's sine and cosine of k degrees; the logarithm's log10 k / 1.95, its step 0 as 1)
  assert.deepEqual([0, 1, 64, 127].map(k => shapeFrequency(e(1), k)), [1000, 1007.8125, 1500, 1992.1875]);
  assert.deepEqual([0, 30, 90, 126].map(k => Math.round(shapeFrequency(e(2), k))), [1000, 1500, 2000, 1809]);
  assert.deepEqual([0, 30, 90].map(k => Math.round(shapeFrequency(e(5), k))), [1000, 2000, 3000]);
  assert.deepEqual([0, 60, 90].map(k => Math.round(shapeFrequency(e(6), k))), [3000, 2000, 1000]);
  assert.deepEqual([0, 1, 10, 100, 126].map(k => Math.round(shapeFrequency(e(18), k))), [1000, 1000, 1513, 2026, 2077]);
  // (the logarithm under 0 is 0; a shape CODAL has no interpolation for keeps its start)
  assert.equal(shapeFrequency({ frequency: 100, endFrequency: 0, steps: 128, shape: 18 }, 126), 0);
  for (const shape of [0, 3, 4, 7, 19, 99]) assert.equal(shapeFrequency(e(shape), 50), 1000, `shape ${shape}`);
  // (the progressions: CODAL's intervals, major, minor, diminished, chromatic, whole tone; up from the root, down from the
  // last step's note, octave by octave)
  assert.deepEqual(Object.fromEntries(Object.entries(PROGRESSIONS).map(([k, v]) => [k, v.length])), { majorScale: 7, minorScale: 7, diminished: 4, chromatic: 12, wholeTone: 6 });
  PROGRESSIONS.chromatic.forEach((r, i) => assert.ok(Math.abs(r - RATIOS[i]) < 1e-6, `${i}: ${r}`));
  const arp = (shape, steps) => ({ frequency: 100, endFrequency: 0, steps, shape });
  assert.deepEqual([0, 1, 2, 6, 7, 8].map(k => Math.round(shapeFrequency(arp(8, 16), k))), [100, 113, 125, 188, 200, 225]);
  assert.deepEqual([0, 1, 2].map(k => Math.round(shapeFrequency(arp(9, 9), k))), [225, 200, 188]);
  assert.deepEqual([3, 4].map(k => Math.round(shapeFrequency(arp(12, 9), k))), [167, 200]);
  assert.deepEqual([3, 6].map(k => Math.round(shapeFrequency(arp(16, 9), k))), [141, 200]);
  for (let shape = 8; shape <= 17; shape++) for (let k = 0; k < 20; k++) assert.ok(Math.abs(shapeFrequency(arp(shape, 20), k) - refHz(arp(shape, 20), k)) < 1e-3, `${shape}/${k}`);
});

test('#7187 the steps\' samples and the speaker\'s tones: a step\'s share, the last unheard, one step none; the volume\'s ramp of 36; aliasing; edge cases', () => {
  // (the frequency as sampled at 44.1 kHz: past 22050 Hz folded back; none past a float's range)
  assert.equal(SAMPLE_RATE, 44100);
  assert.deepEqual([440, 22050, 30000, 44100, 50000, -440, Infinity, 1e300].map(soundedFrequency), [440, 22050, 14100, 0, 5900, 440, 0, 0]);
  // (four steps of 100 ms: 400, 500, 600 Hz at a quarter each, the third to the end; 800 never heard)
  const lin = effectOf({ freq_start: 400, freq_end: 800, duration: 100, vol_start: 255, vol_end: 0, shape: SHAPES.LINEAR });
  const joined = effectSamples({ ...lin, steps: 4 }).reduce((a, [k, hz]) => (a.length && a.at(-1)[1] === hz ? a.at(-1)[0] += k : a.push([k, hz]), a), []);
  assert.deepEqual(joined, [[1102, 400], [1103, 500], [2205, 600]]);
  assert.deepEqual(effectsSteps([{ ...lin, steps: 4 }]), [[400, 25], [500, 25], [600, 50]]);
  // (MicroPython's 128 steps: 3.125 Hz each, a step under a ms; the first tones, their total its duration)
  const mp = effectsSteps([lin]);
  assert.deepEqual(mp.slice(0, 4), [[400, 1], [403, 1], [409, 1], [412, 1]]);
  assert.equal(mp.reduce((a, x) => a + x[1], 0), 100);
  // (one step, or none: the start frequency throughout; a shape with no interpolation the same)
  assert.deepEqual([1, 0].map(steps => effectsSteps([{ ...lin, steps }])), [[[400, 100]], [[400, 100]]]);
  assert.deepEqual(effectsSteps([{ ...lin, shape: 0 }]), [[400, 100]]);
  // (the volume: from 0 silent its first 36th, then heard; 0 to 0 silent; a duration 0 nothing; under a sample nothing)
  assert.deepEqual(effectsSteps([{ ...lin, steps: 1, volume: 0, endVolume: 1023, duration: 360 }]), [[0, 10], [400, 350]]);
  assert.deepEqual(effectsSteps([{ ...lin, volume: 0, endVolume: 0, duration: 95 }]), [[0, 95]]);
  assert.deepEqual([effectsSteps([{ ...lin, duration: 0 }]), effectSamples({ ...lin, duration: 0 })], [[], []]);
  assert.deepEqual(effectsSteps([{ ...lin, steps: 1, duration: 0 }, { ...lin, steps: 1, frequency: 300, duration: 20 }]), [[300, 20]]);
  // (the steps more than the samples: each step still at its sample, the tones whole ms; 9999 steps of a chromatic scale
  // past a float's range at the end, 0 there as CODAL's float overflows)
  const many = effectsSteps([{ ...lin, steps: 9999, duration: 50 }]);
  assert.equal(many.reduce((a, x) => a + x[1], 0), 50);
  const huge = effectsSteps([{ ...lin, shape: 14, steps: 9999, duration: 1000 }]);
  assert.deepEqual([huge.reduce((a, x) => a + x[1], 0), huge.at(-1)[0]], [1000, 0]);
  // (several effects one after another, the same tones joined)
  assert.deepEqual(effectsSteps([{ ...lin, steps: 1, duration: 40 }, { ...lin, steps: 1, duration: 20 }, { ...lin, steps: 1, frequency: 500, duration: 10 }]), [[400, 60], [500, 10]]);
  assert.equal(soundSteps('400,800,100,255,0,3,0,1;400,400,20,255,255,0,0,1'), effectsSteps([lin, { ...lin, endFrequency: 400, duration: 20, volume: 1023, endVolume: 1023 }]).map(x => x.join(',')).join(';'));
});

test('#7187 the built-in sounds against CODAL\'s formulas: each ms\'s tone; TWINKLE\'s and GIGGLE\'s by hand', () => {
  for (const name of SOUND_NAMES) {
    const effects = parseExpression(BUILTIN_SOUNDS[name]), ours = perMs(effectsSteps(effects)), ref = refTones(effects);
    assert.equal(ours.length, effects.reduce((a, e) => a + e.duration, 0), `${name}'s length`);
    assert.equal(ours.length, ref.length, name);
    // (the same tone each ms but at a step's edge, where the next ms's or the last's is ours; within a Hz of float's)
    const near = (a, b) => Math.abs(a - b) <= 1;
    const bad = ours.map((hz, m) => near(hz, ref[m]) || near(hz, ref[m - 1] ?? -9) || near(hz, ref[m + 1] ?? -9) ? null : `${m}: ${hz} vs ${ref[m]}`).filter(Boolean);
    assert.deepEqual(bad, [], name);
    const edges = ours.filter((hz, m) => !near(hz, ref[m])).length;
    assert.ok(edges <= ours.length / 50, `${name}: ${edges} edges of ${ours.length}`);
  }
  // (TWINKLE: 7 Hz down a major scale in 128 steps over 6722 ms; its first note 7 Hz 2^18 9/8, 2064384 Hz, folded back to
  // 8316 Hz; 127 notes heard, each 52 or 53 ms, two pairs folded to the same tone, 9 and 8 Hz, joined)
  const tw = effectsSteps(parseExpression(BUILTIN_SOUNDS.twinkle));
  assert.equal(tw[0][0], fold(7 * 2 ** 18 * 1.125));
  assert.equal(tw[0][0], 8316);
  assert.deepEqual(tw.filter(([, ms]) => ms !== 52 && ms !== 53), [[9, 105], [8, 105]]);
  assert.equal(tw.reduce((a, x) => a + x[1], 0), 6722);
  // (GIGGLE's first effect: 988 Hz up the major scale in 16 steps of its 190 ms, 12 ms a note, CODAL's intervals)
  const g = effectsSteps([parseEffect(BUILTIN_SOUNDS.giggle.slice(0, 72))]);
  assert.deepEqual(g.slice(0, 8), [[988, 12], [1111, 12], [1235, 12], [1317, 11], [1482, 12], [1647, 12], [1852, 12], [1976, 12]]);
  // (MYSTERIOUS: noise from volume 0, silent 9 ms; its shape 0 one tone)
  assert.deepEqual(soundSteps('mysterious'), '0,9;2390,322;2845,3850');
});

const SYS = { format: 'silinx-system', version: 2, name: 's', nodes: [{ id: 'mb', kind: 'mcu', board: 'microbit-v2', lang: 'micropython', firmware: 'mb/main.py', interfaces: [] }], links: [] };
async function run(py, ms) {
  const r = await prepareSystem(SYS, { firmware: async () => py });
  assert.ok(!r.error, r.error);
  runs.push(r);
  r.sim.run(ms * 1e9);
  const rep = systemReport(r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  return { r, out: rep.terminals['mb.repl'], node: engineOf(r.sim.nodes.get('mb')) };
}
// (the speaker's tones as [ms from the first, Hz])
const tonesOf = n => n.tones.map(x => [Math.round((x.t - n.tones[0].t) / 1e9), x.hz]);

test('#7098 Sound and SoundEffect: their repr, the defaults, the constants, copy, the ranges', async () => {
  const { out } = await run(['from microbit import *', 'print(Sound.GIGGLE, Sound.YAWN, len([n for n in dir(Sound) if n.isupper()]))', 'e = audio.SoundEffect()', 'print(e)',
    'print(audio.SoundEffect.WAVEFORM_SINE, audio.SoundEffect.WAVEFORM_NOISE, audio.SoundEffect.SHAPE_LINEAR, audio.SoundEffect.SHAPE_CURVE, audio.SoundEffect.SHAPE_LOG, audio.SoundEffect.FX_VIBRATO, audio.SoundEffect.FX_TREMOLO, audio.SoundEffect.FX_WARBLE)',
    'c = e.copy()', 'c.freq_end = 100', 'print(e.freq_end, c.freq_end)', 'for k, v in (("duration", 10000), ("vol_end", 256), ("freq_start", -1)):',
    '    try:', '        audio.SoundEffect(**{k: v})', '    except ValueError as x:', '        print(x)', 'c.vol_start = 300', 'try:', '    audio.play(c)', 'except ValueError as x:', '    print(x)', ''].join('\n'), 20);
  assert.equal(out, ["Sound('giggle') Sound('yawn') 10", 'SoundEffect(freq_start=500, freq_end=2500, duration=500, vol_start=255, vol_end=0, waveform=3, fx=0, shape=18)',
    '0 4 1 2 18 1 2 3', '2500 100', 'duration out of range', 'vol_end out of range', 'freq_start out of range', 'vol_start out of range', ''].join('\n'));
});

test('#7098 audio.play: a built-in sound\'s tones on the speaker in their time; an effect while the program goes on, is_playing; stop; the sound said', async () => {
  const { out, node, r } = await run(['from microbit import *', 'audio.play(Sound.HAPPY)', 'print(running_time(), audio.is_playing())',
    'audio.play(audio.SoundEffect(freq_start=400, freq_end=800, duration=100, shape=audio.SoundEffect.SHAPE_LINEAR), wait=False)', 'print(audio.is_playing())', 'sleep(150)',
    'print(audio.is_playing())', 'audio.play(Sound.YAWN, wait=False, pin=None)', 'sleep(50)', 'audio.stop()', 'print(audio.is_playing())', 'audio.play(Sound.TWINKLE, wait=False)', ''].join('\n'), 1600);
  assert.equal(out, '1259 False\nTrue\nFalse\nFalse\n');
  // (HAPPY's tones, then the 0 that ends it; the effect's at 1259 ms, then YAWN's for 50 ms, then stopped)
  const happy = soundSteps('happy').split(';').map(x => x.split(',').map(Number));
  const t = tonesOf(node);
  let at = 0;
  happy.forEach(([hz], i) => { assert.deepEqual(t[i], [at, hz], `HAPPY's tone ${i}`); at += happy[i][1]; });
  assert.deepEqual(t[happy.length], [1259, 0]);
  const eff = soundSteps('400,800,100,255,0,3,0,1').split(';').map(x => x.split(',').map(Number));
  assert.deepEqual(t.slice(happy.length + 1, happy.length + 4), [[1259, eff[0][0]], [1259 + eff[0][1], eff[1][0]], [1259 + eff[0][1] + eff[1][1], eff[2][0]]]);
  assert.deepEqual(node.sounds.map(s => s.name), ['Sound.HAPPY', 'SoundEffect', 'Sound.YAWN', 'Sound.TWINKLE']);
  // (TWINKLE still playing at the run's end: its name the board's state, the four sounds played)
  const st = microbitState(r.sim, { id: 'mb', outputs: [], senses: {} }, () => 0);
  assert.deepEqual([st.sound, st.played, st.speaker > 0], ['Sound.TWINKLE', 4, true]);
});
