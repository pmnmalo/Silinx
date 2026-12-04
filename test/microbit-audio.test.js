// The micro:bit's audio (#7098, core/microbit-audio.js, core/microbit-sounds.js, core/microbit-python-audio.js): CODAL's
// sound expressions read (their fields at CODAL's offsets, read here again by a pattern of their own), the ten built-in
// sounds, an effect's tones (a linear sweep step by step, its volume to 0 silent, an arpeggio's scale); a program's
// Sound and SoundEffect (repr, defaults, constants, copy, the ranges), audio.play on the speaker (the tones its node
// says, their times, wait=False and is_playing, stop, pin=None), the sound playing on the emulated board. Each run
// asserts no warnings.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/system-run.js';
import { engineOf } from '../core/system-contract.js';
import { parseEffect, parseExpression, effectsSteps, effectOf, soundSteps, SOUND_NAMES, SHAPES, STEP_MS } from '../core/microbit-audio.js';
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

test('#7098 an effect\'s tones: a linear sweep each 10 ms, silent at volume 0, the same tones joined; an arpeggio up its scale; the built-in sounds\' lengths', () => {
  const lin = effectOf({ freq_start: 400, freq_end: 800, duration: 100, vol_start: 255, vol_end: 0, shape: SHAPES.LINEAR });
  assert.deepEqual(effectsSteps([lin]), [400, 440, 480, 520, 560, 600, 640, 680, 720, 760].map(hz => [hz, STEP_MS]));
  assert.deepEqual(effectsSteps([effectOf({ vol_start: 0, vol_end: 0, duration: 95 })]), [[0, 95]]);
  assert.deepEqual(effectsSteps([effectOf({ freq_start: 300, freq_end: 300, duration: 40, shape: SHAPES.CURVE }), { ...lin, duration: 20 }]), [[300, 40], [400, 10], [600, 10]]);
  // (the curve and the log: from the start to near the end, rising, never past it)
  for (const shape of [SHAPES.CURVE, SHAPES.LOG]) {
    const hz = effectsSteps([effectOf({ freq_start: 1000, freq_end: 2000, duration: 300, vol_end: 255, shape })]).map(x => x[0]);
    assert.ok(hz[0] === 1000 && hz.every((h, i) => i === 0 || h > hz[i - 1]) && hz.at(-1) < 2000 && hz.at(-1) > 1900, `${shape}: ${hz}`);
  }
  // (giggle's first effect: 988 Hz up a major scale, a note each of its 16 steps' share of its 190 ms)
  const g = effectsSteps([parseEffect(BUILTIN_SOUNDS.giggle.slice(0, 72))]).map(x => x[0]);
  assert.deepEqual(g.slice(0, 5), [988, 1109, 1245, 1319, 1480].map(f => f));
  // (each sound's tones last its effects' durations)
  for (const name of SOUND_NAMES) {
    const total = soundSteps(name).split(';').reduce((a, x) => a + Number(x.split(',')[1]), 0);
    assert.equal(total, parseExpression(BUILTIN_SOUNDS[name]).reduce((a, e) => a + e.duration, 0), name);
  }
  assert.equal(soundSteps('400,800,100,255,0,3,0,1;400,400,20,255,255,0,0,1'), '400,10;440,10;480,10;520,10;560,10;600,10;640,10;680,10;720,10;760,10;400,20');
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
  assert.deepEqual(t.slice(happy.length + 1, happy.length + 4), [[1259, 400], [1269, 440], [1279, 480]]);
  assert.deepEqual(node.sounds.map(s => s.name), ['Sound.HAPPY', 'SoundEffect', 'Sound.YAWN', 'Sound.TWINKLE']);
  // (TWINKLE still playing at the run's end: its name the board's state, the four sounds played)
  const st = microbitState(r.sim, { id: 'mb', outputs: [], senses: {} }, () => 0);
  assert.deepEqual([st.sound, st.played, st.speaker > 0], ['Sound.TWINKLE', 4, true]);
});
