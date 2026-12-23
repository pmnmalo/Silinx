// The processor boards' examples on a board with no shield (#9790): blinky blinks the board's own LED at each step, where the
// shield leaves one free; every program's switches and buttons pulled down in the chip, where it has a pull-down; uart
// answers on the board's USB serial port. No warnings. (With the shield: test/processor-examples-*.test.js.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import './ui/core-hooks.js';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { PROCESSOR_EXAMPLES } from '../core/examples.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-bare-processor-boards-'); await writeConfig({ mode: 'silinx' }); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function ok(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return r.structuredContent;
}
const BENCH = 'bench.circ.json';
// a project of the example, its bench the board's part alone: { name, node (its folder) }
async function bare(example) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await ok('new_project_from_example', { name, example });
  const m = JSON.parse(await P.readFile(name, BENCH));
  m.parts = m.parts.filter((p) => p.firmware);
  m.wires = [];
  assert.equal(m.parts.length, 1, example);
  await P.writeFile(name, BENCH, JSON.stringify(m, null, 2));
  return { name, node: m.parts[0].firmware.split('/')[0] };
}
async function shows({ name, node }, ms) {
  const r = await ok('try_it', { project: name, bench: BENCH, time_ns: ms * 1e6 });
  assert.deepEqual([r.warnings, r.errors], [[], []], name);
  return r.boards[node];
}
// (a step every 400 ms: 2 done at 1000 ms, 3 at 1300 ms; the Pico's some 200 ms later, its MicroPython started first)
const OWN = { arduino: (b) => b.led, pico: (b) => b.led, nucleo: (b) => b.led, bluepill: (b) => b.led, g2et: (b) => b.lights['D3 red'] };
for (const [k, led] of Object.entries(OWN)) {
  test(`#9790 blinky-${k} with no shield: the board's own LED off at step 2, on at step 3`, async () => {
    const p = await bare(`blinky-${k}`), late = k === 'pico' ? 250 : 0, at2 = led(await shows(p, 1000 + late)), at3 = led(await shows(p, 1300 + late));
    // (the Uno's and the G2ET's on the shift register's clock: its pulses, a few hundredths of the time)
    assert.ok(at2 < 0.1, `step 2: ${at2}`);
    assert.ok(at3 > 0.9, `step 3: ${at3}`);
  });
}

test('#9845 the micro:bit\'s six with no shield: every switch reads off, SW2 and SW3 on pins the board does not pull up; no warnings', async () => {
  const LEDS = ['P0', 'P1', 'P2', 'P8', 'P9', 'P12', 'P19', 'P20'];
  const lit = (b) => LEDS.map((p, i) => (b.pins[p] === 1 ? `LD${i}` : null)).filter(Boolean);
  // (blinky neither paused nor inverted; lock's digit, LD7..LD4, 0; traffic by day, the cars' green; clock at 1 s)
  const at1300 = { blinky: ['LD3'], traffic: ['LD1', 'LD5'], stopwatch: [], clock: ['LD0', 'LD7'], lock: [], uart: [] };
  assert.deepEqual(Object.keys(at1300).map((n) => `${n}-microbit`), PROCESSOR_EXAMPLES.nrf52);
  for (const [n, leds] of Object.entries(at1300)) assert.deepEqual(lit(await shows(await bare(`${n}-microbit`), 1300)), leds, n);
});

test('#9790 uart with no shield: "Hi" typed on the board\'s USB serial port comes back', async () => {
  for (const [k, port] of [['nucleo', 'usb'], ['pico', 'repl']]) {
    const { name, node } = await bare(`uart-${k}`);
    await P.writeFile(name, 'hi.stim.json', JSON.stringify({ format: 'silinx-stimulus', version: 1, controls: [], type: [{ terminal: `${node}.${port}`, text: 'Hi', at_ns: 5e8 }] }));
    await P.updateProject(name, (x) => ({ ...x, system: { ...x.system, simulate: { stimulus: 'hi.stim.json', ms: 800 } } }));
    const r = await ok('simulate', { project: name });
    assert.deepEqual([r.terminals[`${node}.${port}`], r.warnings, r.errors], ['Hi', [], []], k);
  }
});

test('#9790 every program pulls its switches and buttons down, where its chip can', () => {
  const all = Object.values(PROCESSOR_EXAMPLES).flat(), of = (k) => all.filter((n) => n.endsWith(`-${k}`));
  const read = (n, f) => fs.readFileSync(path.join(ROOT, 'examples', n, f), 'utf8');
  const count = (text, re) => (text.match(re) ?? []).length;
  for (const k of ['pico', 'esp32', 'esp32s3', 'esp32c3']) {
    assert.equal(of(k).length, 6, k);
    for (const n of of(k)) {
      const text = read(n, `${k}/main.py`);
      assert.deepEqual([count(text, /^SWS = .*Pin\.PULL_DOWN\)/gm), count(text, /^BTNS = .*Pin\.PULL_DOWN\)/gm)], [1, k === 'esp32' ? 0 : 1], n);
    }
  }
  const C = { nucleo: [/GPIOB->PUPDR = .*0xAA00AA00UL/], bluepill: [/GPIOA->CRL = 0x88888888UL/], g2et: [/P1REN \|= BIT0 \| BIT4 \| BIT5 \| BIT6 \| BIT7;/, /P2REN \|= BIT3 \| BIT4 \| BIT5;/],
    fr2433: [/P1REN \|= BIT0 \| BIT1 \| BIT2 \| BIT3 \| BIT6 \| BIT7;/, /P2REN \|= BIT4 \| BIT5;/] };
  for (const [k, res] of Object.entries(C)) for (const n of of(k)) for (const re of res) assert.match(read(n, `${k}/board.c`), re, n);
});
