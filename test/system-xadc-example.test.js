// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The adc-xadc System example (#9273): a Basys 3 (examples/adc-xadc/fpga/adc_xadc.vhd) reading a potentiometer with its
// XADC, the wiper on JXADC1 (VAUXP6), JXADC7 (VAUXN6) on GND, a 24 kΩ resistor above the 10 kΩ potentiometer from the
// header's 3V3 (examples/adc-xadc/bench/bench.circ.json: the wiper at most 0.97 V, inside the XADC's 0 to 1 V); the code
// shown in hexadecimal on the four displays and a bar of its top 4 bits on the LEDs. Its System checked with no warning;
// run from its own files on either engine (#9268: the circuit's voltage on the XADC's input), the code ⌊V × 4096⌋ read on
// the displays (each multiplexed digit decoded from its segments), at the potentiometer's middle and turned.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeSystem } from '../core/bench-doc.js';
import { withNodePins } from '../core/bench-constraints.js';
import { analyzeSystem } from '../core/bench-check.js';
import { normalizeCircuit } from '../core/circuit.js';
import { systemInputs, systemFromInputs, systemReport } from '../core/bench-run.js';
import { netlistOf } from '../core/compiled-sim.js';
import { primitiveSources } from '../core/unisim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { designOf } from './compiled-diff.js';
import { ROOT } from './examples-lib.mjs';
import { exampleSystemText } from './example-system.mjs';
import { scratchEnv } from './server-helpers.js';

const DIR = path.join(ROOT, 'examples/adc-xadc');
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const XDC = 'fpga/adc_xadc.xdc', CIRC = 'bench.circ.json', EX_CIRC = 'bench/bench.circ.json';   // (its copy's bench at its root, #7426; the example's in bench/)
const { system: SYS, problems } = withNodePins(normalizeSystem(JSON.parse(exampleSystemText('adc-xadc'))), { [XDC]: read(XDC) });
const SOURCES = [{ path: 'fpga/adc_xadc.vhd', lang: 'vhdl', role: 'design', text: read('fpga/adc_xadc.vhd') }];
const design = designOf(SOURCES, 'adc_xadc');
const PORTS = { adc_xadc: design.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) };
const netlist = netlistOf(design, { run: yosysNode });
// the displays' segments (seg(0) a … seg(6) g, lit at 0) of each hexadecimal digit, seg(6) first
const SEGS = ['1000000', '1111001', '0100100', '0110000', '0011001', '0010010', '0000010', '1111000', '0000000', '0010000', '0001000', '0000011', '1000110', '0100001', '0000110', '0001110'];

// the example's circuit, its potentiometer at pos %; the System run on `engine` for 2.8 ms, the displays read: each anode's digit
async function run(engine, pos) {
  const c = JSON.parse(read(EX_CIRC));
  c.parts.find((p) => p.id === 'RV1').pos = pos;
  const inputs = await systemInputs(SYS, { ports: PORTS, netlist: () => netlist, engines: { fpga: engine }, circuit: async () => JSON.stringify(c),
    rtl: () => ({ sources: [...primitiveSources(SOURCES), ...SOURCES], top: 'adc_xadc' }) });
  assert.equal(inputs.error, undefined);
  const r = systemFromInputs(SYS, inputs);
  assert.equal(r.error, undefined);
  const f = r.sim.nodes.get('fpga'), digits = {};
  // (a sample every 200 µs: each display lit for 655 µs of every 2.6 ms)
  for (let t = 200; t <= 2800; t += 200) {
    r.sim.run(t * 1e6);
    const an = [3, 2, 1, 0].map((k) => f.value(`an[${k}]`)).join(''), seg = [6, 5, 4, 3, 2, 1, 0].map((k) => f.value(`seg[${k}]`)).join('');
    const which = ['0111', '1011', '1101', '1110'].indexOf(an);
    if (which >= 0) digits[3 - which] = SEGS.indexOf(seg);
  }
  return { rep: systemReport(r), shown: [3, 2, 1, 0].map((k) => digits[k]), bar: Array.from({ length: 16 }, (_, k) => f.value(`led[${k}]`)).join('') };
}

test('#9273 the adc-xadc example: its System and its circuit checked, no warning; its pins from its constraints file', () => {
  assert.deepEqual(problems, []);
  assert.deepEqual([SYS.nodes[0].board, SYS.nodes[0].pins.vauxp6, SYS.nodes[0].pins.vauxn6, SYS.nodes[0].pins.clk], ['basys3', 'J3', 'K3', 'W5']);
  const { diags } = analyzeSystem(SYS, { modules: PORTS, files: [CIRC, XDC], circuits: { [CIRC]: normalizeCircuit(JSON.parse(read(EX_CIRC))) }, constraints: { [XDC]: read(XDC) } });
  assert.deepEqual(diags.map((d) => `${d.severity}: ${d.message}`), []);
});

for (const engine of ['compiled', 'event']) {
  test(`#9273 the adc-xadc example run (${engine}): the potentiometer's code on the displays (0 then three hexadecimal digits) and the bar of its top bits; turned, they follow`, async () => {
    // (the wiper at pos % from its end 1 (under R1): V = 3.3 × 10k × (1 − pos / 100) / 34k, the code ⌊V × 4096⌋)
    for (const pos of engine === 'compiled' ? [50, 10, 90] : [50]) {
      const want = Math.floor(3.3 * 10000 * (1 - pos / 100) / 34000 * 4096);
      const { rep, shown, bar } = await run(engine, pos);
      assert.deepEqual([rep.errors, rep.warnings], [[], []]);
      assert.equal(shown[0], 0, `the left display: ${shown}`);
      const code = shown[1] * 256 + shown[2] * 16 + shown[3];
      assert.ok(Math.abs(code - want) <= 4, `${pos} %: ${code.toString(16)} shown, about ${want.toString(16)}`);
      assert.equal(bar, Array.from({ length: 16 }, (_, k) => +((code >> 8) > k)).join(''));
    }
  });
}

let tmp;
before(async () => { tmp = await scratchEnv('silinx-xadc-example-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let id = 0;
async function call(name, args = {}) {
  const { handle } = await import('../server/mcp.js');
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

test('#9273 adc-xadc made with the MCP server: listed, checked (no warning), tried on its bench, its potentiometer turned by a control (the bar of LEDs follows)', async () => {
  const ex = await ok('list_examples', {});
  assert.deepEqual(ex.data.examples.find((e) => e.name === 'adc-xadc'), { name: 'adc-xadc', starts: ['multi'], boardType: null, top: null, simTop: null, board: null, device: null, devices: [{ label: 'fpga', board: 'basys3', name: 'Digilent Basys 3' }], files: 1 });
  await ok('new_project_from_example', { name: 'ax', example: 'adc-xadc' });
  const c = await ok('check_drawing', { project: 'ax', file: 'bench.circ.json' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  // (the XADC's two inputs on their JXADC pins, the circuit checked)
  assert.match(c.text, /vauxn6 at JXADC7 \(K3\), vauxp6 at JXADC1 \(J3\)/);
  assert.equal(c.text.split('\n').at(-1), 'Process "Check Circuit" of bench.circ.json completed successfully.');
  // (each LED's brightness over the run, dark until the first conversion; its middle: 0.485 V, 7C3h, LD0..LD6 lit; turned to 10 % at 1 ms: 0.874 V, DF8h, LD0..LD12)
  const bar = (n) => Array.from({ length: 16 }, (_, k) => +(k < n));
  const a = await ok('try_it', { bench: true, project: 'ax', time_ns: 3e6, controls: [] });
  assert.deepEqual([a.data.boards.fpga.leds.map(Math.round), a.data.warnings, a.data.errors], [bar(7), [], []]);
  const b = await ok('try_it', { bench: true, project: 'ax', time_ns: 3e6, controls: [{ node: 'bench', control: 'RV1', value: 10, at_ns: 1e6 }] });
  assert.deepEqual([b.data.boards.fpga.leds.map(Math.round), b.data.warnings, b.data.errors], [bar(13), [], []]);
});
