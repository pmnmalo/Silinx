// A bench's device's module's pins, read at the click of + EMIO Line (web/js/circuit-signals.js pins(), #9245, #10654), without a
// browser: uart-zynq's bench, its constraints file's reads answered one at a time. A read that a save or a change on disk
// overtakes still answers with the pins it read, so the line goes on a free pin, never on one the module is on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { BENCH_PATH, readBenchModel } from '../core/bench-doc.js';
import { emioAdd } from '../core/zynq-ps-map.js';

registerHooks({ resolve: (s, c, next) => next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c) });
const page = new EventTarget();
for (const f of ['addEventListener', 'removeEventListener']) globalThis[f] = page[f].bind(page);
const { mountCircuitSignals } = await import('../web/js/circuit-signals.js');

const example = (f) => fs.readFileSync(new URL(`../examples/uart-zynq/${f}`, import.meta.url), 'utf8');
const BENCH = example('bench/bench.circ.json'), XDC = example('zybo/leds.xdc');
const PINS = { clk: 'K17', 'sw<0>': 'G15', 'sw<1>': 'P15', 'sw<2>': 'W13', 'led<0>': 'M14', 'led<1>': 'M15', 'led<2>': 'G14', 'led<3>': 'D18' };
const settle = () => new Promise((r) => setTimeout(r, 0));

// the bench mounted, each read of its constraints file waiting in `reads` for its answer
function mount() {
  const { system } = readBenchModel(BENCH, { path: BENCH_PATH, project: 'uart' }), reads = [];
  const M = JSON.parse(BENCH);
  const signals = mountCircuitSignals({ M: () => M, render: () => {},
    bench: () => ({ path: BENCH_PATH, system, project: null, read: (f) => new Promise((ok, fail) => { reads.push({ f, ok, fail }); }) }) });
  return { signals, reads };
}

test('#10654 the pins asked for while a later read of the bench is under way: those this read found, not none', async () => {
  const { signals, reads } = mount();
  let pins = null;
  const asked = signals.pins('F1').then((p) => { pins = p; });
  await settle();
  page.dispatchEvent(new Event('silinx:doc-saved'));   // (the bench just saved: read again)
  await settle();
  assert.deepEqual(reads.map((r) => r.f), ['zybo/leds.xdc', 'zybo/leds.xdc']);
  reads[0].ok(XDC);
  await asked;
  assert.deepEqual(pins, PINS);
  // + EMIO Line's pin: the Zybo Z7's first free one; with no pins read, the module's own led[0]
  assert.deepEqual(emioAdd(undefined, 'zybo-z7', '20', pins), { 0: 'led6_rgb[0]' });
  assert.deepEqual(emioAdd(undefined, 'zybo-z7', '20', {}), { 0: 'led[0]' });
  // what is shown is the later read's
  assert.equal(signals.shown(), null);
  reads[1].ok(XDC);
  await settle();
  assert.ok(signals.shown());
  signals.destroy();
});

test('#10654 the pins asked for with nothing else under way, of a part with none, and with no constraints file', async () => {
  const { signals, reads } = mount();
  const ask = async (id, answer) => { const p = signals.pins(id); await settle(); answer(reads.at(-1)); return p; };
  assert.deepEqual(await ask('F1', (r) => r.ok(XDC)), PINS);
  assert.deepEqual(await ask('T1', (r) => r.ok(XDC)), {});
  assert.deepEqual(await ask('F1', (r) => r.fail(new Error('no such file'))), {});
  signals.destroy();
  page.dispatchEvent(new Event('silinx:doc-saved'));
  await settle();
  assert.equal(reads.length, 3);
});
