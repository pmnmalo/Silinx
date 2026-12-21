// The analog/digital boundary on an FPGA's analog header (#9268): a Basys 3 on the bench, its design's XADC reading VAUX6
// (its ports vauxp6 on JXADC1, J3, and vauxn6 on JXADC7, K3), a potentiometer between the board's 3V3 and GND its wiper on
// JXADC1: the XADC's code of the wiper's voltage (VAUXP − VAUXN, its unipolar range 0 to 1 V, 4096 codes a volt) on the
// LEDs (its top 8 bits), on either engine; the pot moved, the new code; above 1 V, FFFh; JXADC7's voltage (VAUXN) subtracted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf } from './compiled-diff.js';
import { netlistOf } from '../core/compiled-sim.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { systemInputs, systemFromInputs } from '../core/bench-run.js';
import { primitiveSources } from '../core/unisim.js';
import { engineOf } from '../core/bench-contract.js';
import { XadcHeader } from '../core/emulate-xadc.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { XADC_TOP } from './xadc-design.mjs';

// (XADC_TOP with VAUX6's pins its ports)
const TOP = XADC_TOP.replace('port (clk : in std_logic;', 'port (clk, vauxp6, vauxn6 : in std_logic;')
  .replace("VAUXP => (others => '0'), VAUXN => (others => '0')", "VAUXP => (6 => vauxp6, others => '0'), VAUXN => (6 => vauxn6, others => '0')");
const PINS = { clk: 'W5', vauxp6: 'J3', vauxn6: 'K3', ...Object.fromEntries(['U16', 'E19', 'U19', 'V19', 'W18', 'U15', 'U14', 'V14'].map((p, k) => [`led<${k}>`, p])) };
const SOURCES = [{ path: 'adcled.vhd', lang: 'vhdl', role: 'design', text: TOP }];
// (the Basys 3 at (0, 0): its 3V3 (0, 5), GND (0, 4), JXADC1 (0, 11); a potentiometer R1 at (-10, 20), its pin 1 on 3V3,
// its wiper on JXADC1, its pin 3 on GND)
const bench = (pos) => normalizeCircuit({ name: 'bench', parts: [{ id: 'B1', type: 'fpga-basys3', x: 0, y: 0, label: 'fpga' }, { id: 'R1', type: 'potentiometer', x: -10, y: 20, pos }],
  wires: [{ id: 'v', points: [[0, 5], [-12, 5], [-12, 20], [-10, 20]] }, { id: 'w', points: [[-9, 20], [-9, 11], [0, 11]] }, { id: 'g', points: [[0, 4], [-14, 4], [-14, 22], [-8, 22], [-8, 20]] }] });
const SYS = normalizeSystem({ format: 'silinx-system', version: 2, name: 'a', nodes: [{ id: 'fpga', kind: 'fpga', module: 'adcled', board: 'basys3', pins: PINS, interfaces: [] },
  { id: 'bench', kind: 'circuit', circuit: 'src/bench.circ.json', interfaces: [] }], links: [] });
const design = designOf(SOURCES, 'adcled');
const ports = { adcled: design.top.ports.map((p) => ({ name: p.name, dir: p.dir, width: p.sig.t.w })) };
const net = netlistOf(design, { run: yosysNode });

async function run(engine, circuit) {
  const ins = await systemInputs(SYS, { ports, netlist: () => net, firmware: () => '', engines: { fpga: engine }, circuit: async () => JSON.stringify(circuit),
    rtl: () => ({ sources: [...primitiveSources(SOURCES), ...SOURCES], top: 'adcled' }) });
  assert.equal(ins.error, undefined);
  const r = systemFromInputs(SYS, ins);
  assert.equal(r.error, undefined);
  const leds = () => Array.from({ length: 8 }, (_, k) => r.sim.nodes.get('fpga').value(`led[${k}]`)).reduce((a, b, k) => a | (b << k), 0);
  return { r, leds };
}
// (the code's top 8 bits of a voltage, VAUXP − VAUXN)
const top8 = (v) => Math.min(4095, Math.floor(Math.max(0, v) * 4096)) >> 4;

test('#9268 the header\'s voltages: a pin\'s VAUX channel, VAUXP − VAUXN held to 0 to 1 V; a pin of none', () => {
  const h = new XadcHeader({ J3: { ch: 6, side: 'p' }, K3: { ch: 6, side: 'n' } });
  assert.deepEqual(h.pins, ['J3', 'K3']);
  assert.deepEqual(h.set('J3', 0.6), { what: 'vaux6', volts: 0.6 });
  assert.deepEqual(h.set('K3', 0.2), { what: 'vaux6', volts: 0.6 - 0.2 });
  assert.deepEqual(h.set('K3', 0.9), { what: 'vaux6', volts: 0 }, 'below 0: 0');
  assert.deepEqual(h.set('J3', 3.3), { what: 'vaux6', volts: 1 }, 'above 1 V: 1 V');
  assert.deepEqual(h.set('K3', null), { what: 'vaux6', volts: 1 }, 'floating: 0 V');
  assert.equal(h.set('A1', 1), null);
});

for (const engine of ['compiled', 'event']) {
  test(`#9268 a potentiometer on a Basys 3's JXADC1 (${engine}): its XADC's code of the wiper's voltage; moved, the new one; JXADC7's subtracted`, async () => {
    const { r, leds } = await run(engine, bench(80));
    assert.ok(r.sim.nodes.get('fpga').inputs.includes('~J3'));
    r.sim.run(200e6);
    assert.equal(leds(), top8(0.66), '80 %: 0.66 V');
    engineOf(r.sim.nodes.get('bench')).setSensed('R1', 'pos', 90);
    r.sim.run(400e6);
    assert.equal(leds(), top8(0.33), '90 %: 0.33 V');
    engineOf(r.sim.nodes.get('bench')).setSensed('R1', 'pos', 50);
    r.sim.run(600e6);
    assert.equal(leds(), 0xff, '1.65 V: above the XADC\'s 1 V, FFFh');
    // (its VAUXN's pin, JXADC7, at 0.33 V: VAUXP − VAUXN)
    engineOf(r.sim.nodes.get('bench')).setSensed('R1', 'pos', 70);
    r.sim.nodes.get('fpga').setPin('~K3', 0.33);
    r.sim.run(800e6);
    assert.equal(leds(), top8(0.99 - 0.33), 'VAUXP 0.99 V, VAUXN 0.33 V');
  });
}

test('#9268 a VAUX input a cable sets is the circuit\'s: the Analog inputs\' control refused on it, another channel set', async () => {
  const { setXadc } = await import('../core/bench-emu-watch.js');
  const { r } = await run('compiled', bench(80));
  r.sim.run(10e6);
  assert.throws(() => setXadc(r.sim, 'fpga', 'adcled.adc', 'vaux6', 0.5), /^Error: fpga: vaux6 is its circuit's: J3 wired on the bench$/);
  setXadc(r.sim, 'fpga', 'adcled.adc', 'vaux7', 0.5);
  setXadc(r.sim, 'fpga', 'adcled.adc', 'temp', 30);
  const h = new XadcHeader({ J3: { ch: 6, side: 'p' }, K3: { ch: 6, side: 'n' }, M2: { ch: 7, side: 'p' } });
  assert.deepEqual(h.wired('vaux6'), []);
  h.set('J3', 0.5);
  assert.deepEqual([h.wired('vaux6'), h.wired('vaux7'), h.wired('temp')], [['J3'], [], []]);
});
