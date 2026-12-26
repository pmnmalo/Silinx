// Convert to Schematic of the digital -circuit examples (#3901; the analog ones, #10947, have no logic to prove: what it says of them, below): each circuit's schematic, in VHDL and in Verilog, compiles
// with no message and is proved to do what the circuit's digital model does; what its ICs become; no warning.
// (traffic-circuit holds no circuit: its modules are a state diagram, a Boolean algebra and a schematic.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { convert, proved, symbolsOf } from './circuit-to-sch-helpers.mjs';
import { ANALOG_ORDER } from '../core/examples.js';
import { loadTranslator } from '../core/translate-lazy.js';

await loadTranslator();   // (the circuits' Verilog, #10009)

const ROOT = new URL('../examples/', import.meta.url);
// { example: [its circuit, its schematic's symbols, the proof's warnings] }
const ASYNC = /^Complex async reset for dff `/;   // (the 7490's reset and set to 9, Yosys's model of it, on both sides)
const EXAMPLES = {
  'blinky-circuit': ['bench/bench', { busjoin: 1, decoder: 1, xor2: 3, 'module sn74ls161': 1, gnd: 1, vcc: 1 }, 0],
  'breadboard-circuit': ['bench/bench', { busjoin: 1, 'module sn74ls161': 1, 'module sn74ls194': 1, and2: 2, xor2: 2, gnd: 2, vcc: 2 }, 0],
  'gates-circuit': ['bench/bench', { nand4: 1, nand3: 4, inv: 3, slice: 4 }, 0],
  'lock-circuit': ['src/sync', { busjoin: 1, fd: 4, slice: 4 }, 0],
  'stopwatch-circuit': ['bench/bench', { inv: 14, 'module sn74ls47': 2, 'module sn74ls90': 2, and2: 1, vcc: 4, gnd: 2 }, 8],
};
test('#3901 every example with a digital circuit alone is one of these', () => {
  const circuits = fs.readdirSync(ROOT).filter((n) => /-circuit$/.test(n) && fs.readdirSync(new URL(`${n}/`, ROOT), { recursive: true }).some((f) => /\.circ\.json$/.test(f)));
  assert.deepEqual(circuits.sort(), [...Object.keys(EXAMPLES), ...ANALOG_ORDER].sort());
});
for (const [name, [file, symbols, async]] of Object.entries(EXAMPLES)) for (const lang of ['vhdl', 'verilog']) {
  test(`#3901 ${name} in ${lang}: its schematic does what the circuit does`, async () => {
    const v = await proved(JSON.parse(fs.readFileSync(new URL(`${name}/${file}.circ.json`, ROOT), 'utf8')), lang);
    assert.deepEqual([v.r.errors, v.r.warnings, v.diagnostics, v.compiled, v.status], [undefined, [], [], [], 'proved'], `${v.why}`);
    assert.deepEqual([symbolsOf(v.r), v.warnings.filter((w) => ASYNC.test(w)).length, v.warnings.filter((w) => !ASYNC.test(w))], [symbols, async, []]);
  });
}
test('#10947 the analog examples: what Convert to Schematic says of each, its capacitor and its instruments left out', async () => {
  const said = async (n) => { const r = await convert(JSON.parse(fs.readFileSync(new URL(`${n}/bench/bench.circ.json`, ROOT), 'utf8'))); return r.errors ?? r.warnings; };
  const without = (x) => `${x} is not converted: the schematic is the circuit's logic without it`;
  assert.deepEqual(Object.fromEntries(await Promise.all(ANALOG_ORDER.map(async (n) => [n, await said(n)]))), {
    'rc-circuit': ["the circuit 'bench' has no LED nor display: a schematic of it would have no output"],
    'oscillator-circuit': [without('OSC1 (Oscilloscope)'), without('C1 (Capacitor)')],
    'debounce-circuit': ['B1 joins two nets that no output nor supply drives itself (LP1 tip, B1 pin 1 (1), FG1 OUT; R2 pin 1 (1), R1 pin 2 (2), B1 pin 2 (2), U1 pin 13 (6A), …): contacts in series cannot be converted'],
    'pwm-circuit': ["the circuit 'bench' has no LED nor display: a schematic of it would have no output"],
    'ladder-circuit': ["the circuit 'bench' has no LED nor display: a schematic of it would have no output"],
    'nightlight-circuit': ["U1 (Dual comparator (LM393)) cannot be converted, and the circuit's logic reads its pin 2OUT"],
  });
});
