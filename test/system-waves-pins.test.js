// A processor's pins in a Simulate run's waves (#6550, #6541's phase 2: core/system-waves.js recordNodes, the
// scheduler's record): each pin once, as it is on the board: what the node drives; an input with its pull-up, what
// reaches it (a button pulling it low), else its pull-up; an unlinked pin the program drives too (a board alone has
// waves); a pin never 0 nor 1 left out; a node not recorded keeps its linked pins' two waves. On a real AVR (an
// assembled program: D13 an output, high then low; D2 an input with its pull-up, a scripted button pressing it), and on
// the MCP's simulate of a single device project (its VCD: the Uno's pins once each).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { recordNodes, systemWaves } from '../core/system-waves.js';
import { SystemSim } from '../core/system-sim.js';
import { AvrNode, loadAvr8js, CYCLE_PS } from '../core/system-sim-avr.js';
import { avrAssemble } from '../core/avr-asm.js';
import { readVcd } from '../core/vcd.js';
import * as V from '../core/values.js';
import { scratchEnv } from './server-helpers.js';
import './xc16-example-build.mjs';   // (Silinx's XC16, blinky-pic24's C's, #7898, kept in the tests' shared folder)

await loadAvr8js();

// a node whose output `o` follows its script ([{ t, value }]): a button, released (1) until pressed
class Button {
  constructor(script) { this.outputs = ['o']; this.inputs = []; this.script = [...script]; this.v = 1; this.now = 0; this.finished = null; }
  value() { return this.v; }
  setPin() {}
  at() {}
  nextEventTime() { return this.script[0]?.t ?? Infinity; }
  advanceTo(t) { const out = []; while (this.script.length && this.script[0].t <= t) { const c = this.script.shift(); this.v = c.value; out.push({ pin: 'o', t: c.t, value: c.value }); } this.now = t; return out; }
  messages() { return []; }
}

// D13 an output, high, then low after a delay; D2 an input with its pull-up
const PROGRAM = [
  'ldi r16, 0x20', 'out 0x04, r16',   // DDRB: D13 an output
  'ldi r17, 0x04', 'out 0x0B, r17',   // PORTD: D2's pull-up
  'out 0x05, r16',                    // D13 high
  'ldi r18, 0', 'w: dec r18', 'brne w',
  'ldi r16, 0', 'out 0x05, r16',      // D13 low
  'end: rjmp end',
];
const hexOf = () => { const r = avrAssemble(PROGRAM); assert.deepEqual(r.errors, []); return r.hex; };
// a signal's changes as [t, '0' | '1' | 'x']
const changes = s => s.wave.t.map((t, i) => [t, V.toBin(s.wave.v[i])]);

function run({ record = true } = {}) {
  const sim = new SystemSim();
  sim.addNode('uno', new AvrNode({ firmware: { name: 'p.hex', data: hexOf() } }));
  sim.addNode('btn', new Button([{ t: 200e6, value: 0 }, { t: 300e6, value: 1 }]));
  sim.link({ name: 'press', from: 'btn.o', to: 'uno.D2', latency: 1e6 });
  if (record) sim.record('uno');
  sim.run(500e6);
  return sim;
}

test('#6550 a recorded processor\'s pins: each once, its level on the board; an unlinked pin it drives too', () => {
  const { design } = systemWaves(run());
  const uno = design.top.children.find(c => c.name === 'uno');
  // (D2 and D13 the only pins ever 0 or 1: the others floating inputs)
  assert.deepEqual(uno.signals.map(s => s.name), ['D2', 'D13']);
  const [d2, d13] = uno.signals;
  // D13: floating, an output (low) at the program's DDRB write, high at its PORTB write, low after its delay (unlinked:
  // recorded)
  assert.deepEqual(changes(d13), [[0, 'x'], [1 * CYCLE_PS, '0'], [4 * CYCLE_PS, '1'], [774 * CYCLE_PS, '0']]);
  // D2: the button's level reaches it (released 1, pressed 0 from 201 µs, released again from 301 µs), not the pull-up
  // masking the press
  assert.deepEqual(changes(d2).filter(([t]) => t > 100e6), [[201e6, '0'], [301e6, '1']]);
  assert.equal(V.toBin(d2.wave.v[d2.wave.t.findLastIndex(t => t <= 100e6)]), '1');
  // (the links' scope as before: the button's wire)
  assert.deepEqual(design.top.children.find(c => c.name === 'links').signals.map(s => s.name), ['press']);
});

test('#6550 a node not recorded keeps its linked pins\' waves (an Emulate run\'s, the FPGA\'s)', () => {
  const { design } = systemWaves(run({ record: false }));
  assert.deepEqual(design.top.children.find(c => c.name === 'uno').signals.map(s => s.name), ['D2']);
});

test('#6550 recordNodes records the processor boards\' nodes only', () => {
  const sim = new SystemSim();
  sim.addNode('uno', new AvrNode({ firmware: { name: 'p.hex', data: hexOf() } }));
  sim.addNode('btn', new Button([]));
  recordNodes(sim, { nodes: [{ id: 'uno', kind: 'mcu', board: 'arduino-uno' }, { id: 'btn', kind: 'circuit' }, { id: 'gone', kind: 'mcu', board: 'pico' }] });
  assert.deepEqual([...new Set([...sim.recorded.keys()].map(k => k.split('.')[0]))], ['uno']);
  assert.equal(sim.recorded.size, 20, 'the Uno\'s 20 pins');
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-waves-pins-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6550 the MCP\'s simulate of an Arduino\'s single device project: its VCD has the Uno\'s pins once each', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'wp', board: 'arduino-uno' })).isError, false);
  const r = await call('simulate', { project: 'wp', time_ns: 1e6 });
  assert.equal(r.isError, false, r.content[0].text);
  const vcd = readVcd(fs.readFileSync(path.join(P.projectDir('wp'), r.structuredContent.vcd), 'utf8'));
  const names = [...vcd.signals.keys()];
  // (its starter blinks D13: an output, low until its first toggle, a quarter second away; D0 its serial terminal's
  // line, idle high; D1 floating, its USART off: left out)
  // (its pins: the node's own scope's, its vars and regs scopes apart, #6651)
  const uno = names.filter(n => n.split('.').at(-2) === 'uno');
  assert.ok(names.includes('system.uno.regs.r24') || names.some(n => /\.uno\.regs\.SP$/.test(n)), names.join(' '));
  assert.deepEqual(uno.map(n => n.split('.').pop()), ['D0', 'D13']);
  assert.deepEqual(r.structuredContent.warnings, []);
});

test('#6550 each processor\'s example (PIC24, RP2040, ESP32): its pins once each in the VCD (its LEDs\', its UART\'s RX)', { timeout: 300000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 100;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  for (const [example, node, has] of [['blinky-pic24', 'pic', ['RA0', 'RA7']], ['blinky-pico', 'pico', ['GP2', 'GP3']], ['uart-esp32', 'esp32', ['GPIO16']]]) {
    const name = example.replace(/-/g, '_');
    assert.equal((await call('new_project_from_example', { example, name })).isError, false, example);
    const r = await call('simulate', { project: name, time_ns: 2e6 });
    assert.equal(r.isError, false, r.content[0].text);
    const pins = [...readVcd(fs.readFileSync(path.join(P.projectDir(name), r.structuredContent.vcd), 'utf8')).signals.keys()]
      .filter(n => n.split('.').at(-2) === node).map(n => n.split('.').pop());
    assert.equal(new Set(pins).size, pins.length, `${example}: each pin once (${pins.join(' ')})`);
    for (const p of has) assert.ok(pins.includes(p), `${example}: ${p} among ${pins.join(' ')}`);
  }
});

test('#6550 a stimulus holding a processor\'s pin (its header pin, as a click): its level in the pin\'s wave', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 200;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'ws', board: 'arduino-uno' })).isError, false);
  // (D2 held at 1 from 100 µs, at 0 from 200 µs, floating again from 300 µs)
  await P.writeFile('ws', 'press.stim.json', JSON.stringify({ format: 'silinx-stimulus', version: 1, controls: [
    { node: 'uno', control: 'D2', value: 1, at_ns: 100000 }, { node: 'uno', control: 'D2', value: 0, at_ns: 200000 }, { node: 'uno', control: 'D2', value: 'z', at_ns: 300000 }] }));
  await P.updateProject('ws', pj => ({ ...pj, system: { ...pj.system, simulate: { ...pj.system?.simulate, stimulus: 'press.stim.json' } } }));
  const r = await call('simulate', { project: 'ws', time_ns: 1e6 });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.structuredContent.warnings, []);
  const d2 = readVcd(fs.readFileSync(path.join(P.projectDir('ws'), r.structuredContent.vcd), 'utf8')).signals.get('ws.uno.D2');
  assert.ok(d2, 'D2 in the waves');
  assert.deepEqual(d2.changes.filter((_, i) => i % 2 === 0 ? d2.changes[i] > 0 : d2.changes[i - 1] > 0), [100e6, 1, 200e6, 0, 300e6, null]);
});
