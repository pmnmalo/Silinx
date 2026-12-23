// Convert to Schematic of a circuit (#3901, core/circuit-to-sch.js): what each kind of part becomes (a gate IC's gates
// palette gates, the switches and LEDs markers, a contact, a pull, a floating input its level), each small circuit's
// schematic proved to do what the circuit's digital model does; the layout (inputs on the left, outputs on the right); an
// IC's module's file used again or named apart; and the exact warnings and refusals, each in Portuguese too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convert, proved, schematicHdl, symbolsOf } from './circuit-to-sch-helpers.mjs';
import { icBench, msiBench, wiredCircuit } from './circuit-helpers.mjs';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { PARTS, partDef, setModuleParts, setProjectParts } from '../core/circuit-parts.js';
import { moduleParts } from '../core/circuit-modules.js';
import { generateHdl, modulesFromLibrary, normalizeDoc } from '../core/schdoc.js';
import { verifyEquivalence } from '../core/verify.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { moduleIcHdl, moduleIcName } from '../core/circuit-to-sch-ics.js';
import { loadTranslator } from '../core/translate-lazy.js';

await loadTranslator();   // (the circuits' Verilog, #10009)

const P = { id: 'P1', type: 'supply' }, D = { id: 'D1', type: 'led', label: 'y' }, PU = { id: 'R1', type: 'pull-up' };
const sw = (n, label) => ({ id: `S${n}`, type: 'logic-switch', label }), button = (n, label) => ({ id: `S${n}`, type: 'button', label }), U = (type) => ({ id: 'U1', type });
const VCC = 'P1.1 U1.14', GND = 'P1.2 U1.7 D1.2';

// { name: [parts, nets, its symbols, its warnings] }
const DRAWN = {
  'a gate of a 7400': [[P, U('7400'), sw(1, 'a'), sw(2, 'b'), D], [VCC, GND, 'S1.1 U1.1', 'S2.1 U1.2', 'U1.3 D1.1'], { nand2: 1 }, []],
  'a floating input': [[P, U('7400'), sw(1, 'a'), D], [VCC, GND, 'S1.1 U1.1', 'U1.3 D1.1'], { nand2: 1, vcc: 1 }, ['the net of U1 pin 2 (1B) is floating: the schematic reads it high (VCC)']],
  'a floating CMOS input': [[P, U('4011'), sw(1, 'a'), D], [VCC, GND, 'S1.1 U1.1', 'U1.3 D1.1'], { nand2: 1, vcc: 1 }, ['the net of U1 pin 2 (1B) is floating: the schematic reads it high (VCC), where a CMOS input reads X']],
  // (a throw left open joins nothing, #10126: at A, then at B, the common pulled up; then no pull)
  'a slide switch, its B open': [[P, U('7404'), { id: 'X1', type: 'spdt', label: 'w' }, PU, D], [VCC, `${GND} X1.1`, 'X1.2 R1.1 U1.1', 'U1.2 D1.1'], { inv: 1 }, []],
  'a slide switch, its A open': [[P, U('7404'), { id: 'X1', type: 'spdt', label: 'w' }, PU, D], [VCC, `${GND} X1.3`, 'X1.2 R1.1 U1.1', 'U1.2 D1.1'], { inv: 2 }, []],
  'a slide switch, its B open and no pull': [[P, U('7404'), { id: 'X1', type: 'spdt', label: 'w' }, D], [VCC, `${GND} X1.1`, 'X1.2 U1.1', 'U1.2 D1.1'], { inv: 1 }, ['the net of U1 pin 1 (1A), X1 C floats while its contacts are open: the schematic reads it high (VCC)']],
  'a button and a pull-up': [[P, U('7404'), button(1, 'a'), PU, D], [VCC, `${GND} S1.1`, 'S1.2 R1.1 U1.1', 'U1.2 D1.1'], { inv: 2 }, []],
  'a button and a resistor from the supply': [[P, U('7404'), button(1, 'a'), { id: 'R1', type: 'resistor', value: 10000 }, D], [`${VCC} R1.1`, `${GND} S1.1`, 'S1.2 R1.2 U1.1', 'U1.2 D1.1'], { inv: 2 }, []],
  'a button with no pull-up': [[P, U('7404'), button(1, 'a'), D], [VCC, `${GND} S1.1`, 'S1.2 U1.1', 'U1.2 D1.1'], { inv: 2 }, ['the net of U1 pin 1 (1A), S1 pin 2 (2) floats while its contacts are open: the schematic reads it high (VCC)']],
  'a slide switch between the rails': [[P, U('7404'), { id: 'S1', type: 'spdt', label: 'a' }, D], [`${VCC} S1.1`, `${GND} S1.3`, 'S1.2 U1.1', 'U1.2 D1.1'], { inv: 2 }, []],
  'a slide switch between a signal and the supply': [[P, U('7404'), sw(3, 'b'), { id: 'S1', type: 'spdt', label: 'a' }, D], [`${VCC} S1.1`, GND, 'S3.1 S1.3', 'S1.2 U1.1', 'U1.2 D1.1'], { inv: 1, mux2: 1, vcc: 1 }, []],
  'a flip-flop with its preset off': [[P, U('7474'), sw(1, 'clr'), sw(2, 'd'), sw(3, 'clk'), D, { id: 'D2', type: 'led', label: 'nq' }],
    [`${VCC} U1.4`, `${GND} D2.2`, 'S1.1 U1.1', 'S2.1 U1.2', 'S3.1 U1.3', 'U1.5 D1.1', 'U1.6 D2.1'], { fdc: 1, inv: 1 }, []],
  'buses of labels': [[P, U('7404'), sw(1, 'a[1]'), sw(2, 'a[0]'), { id: 'D1', type: 'led', label: 'y[0]' }, { id: 'D2', type: 'led', label: 'y[1]' }],
    [VCC, `${GND} D2.2`, 'S1.1 U1.1', 'S2.1 U1.3', 'U1.2 D2.1', 'U1.4 D1.1'], { busjoin: 1, inv: 2, slice: 2 }, []],
  'a transceiver one way': [[P, U('74245'), sw(1, 'a'), D], ['P1.1 U1.20 U1.1', 'P1.2 U1.10 U1.19 D1.2', 'S1.1 U1.2', 'U1.18 D1.1'], { buf: 1 }, []],
  'two three-state buffers on one net': [[P, U('74125'), { id: 'U2', type: '7404' }, sw(1, 'a'), sw(2, 'b'), sw(3, 'en_n'), PU, D],
    [`${VCC} U2.14`, `${GND} U2.7`, 'S1.1 U1.2', 'S2.1 U1.5', 'S3.1 U1.1 U2.1', 'U2.2 U1.4', 'U1.3 U1.6 R1.1 D1.1'], { inv: 3, mux2: 2, vcc: 1 }, []],
  'two three-state buffers and a pull-up, both off or both on': [[P, U('74125'), sw(1, 'a'), sw(2, 'b'), sw(3, 'g1_n'), sw(4, 'g2_n'), PU, D],
    [VCC, GND, 'S1.1 U1.2', 'S2.1 U1.5', 'S3.1 U1.1', 'S4.1 U1.4', 'U1.3 U1.6 R1.1 D1.1'], { inv: 2, mux2: 2, vcc: 1 }, []],
  'the two halves of a 74244 on one net': [[P, U('74244'), { id: 'U2', type: '7404' }, sw(1, 'a'), sw(2, 'b'), sw(3, 'en_n'), PU, D],
    ['P1.1 U1.20 U2.14', 'P1.2 U1.10 U2.7 D1.2', 'S1.1 U1.2', 'S2.1 U1.11', 'S3.1 U1.1 U2.1', 'U2.2 U1.19', 'U1.18 U1.9 R1.1 D1.1'], { inv: 3, mux2: 2, vcc: 1 }, []],
  'open collectors wired together': [[P, U('7403'), sw(1, 'a'), sw(2, 'b'), sw(3, 'c'), sw(4, 'd'), PU, D],
    [VCC, GND, 'S1.1 U1.1', 'S2.1 U1.2', 'S3.1 U1.4', 'S4.1 U1.5', 'U1.3 U1.6 R1.1 D1.1'], { and2: 1, nand2: 2 }, []],
  'an LED behind a series resistor': [[P, U('7404'), sw(1, 'a'), { id: 'R1', type: 'resistor', value: 330 }, D], [VCC, GND, 'S1.1 U1.1', 'U1.2 R1.1', 'R1.2 D1.1'], { inv: 1 }, []],
  'a capacitor': [[P, U('7404'), button(1, 'a'), PU, { id: 'C1', type: 'capacitor' }, D], [VCC, `${GND} S1.1 C1.2`, 'S1.2 R1.1 U1.1 C1.1', 'U1.2 D1.1'], { inv: 2 },
    ['C1 (Capacitor) is not converted: the schematic is the circuit\'s logic without it']],
  'an IC no LED depends on': [[P, U('7404'), { id: 'U2', type: '7400' }, sw(1, 'a'), D], [`${VCC} U2.14`, `${GND} U2.7`, 'S1.1 U1.1 U2.1', 'U1.2 D1.1'], { inv: 1 },
    ['U2 (7400) is not converted: no LED nor display depends on its outputs']],
};
for (const [name, [parts, nets, symbols, warnings]] of Object.entries(DRAWN)) {
  test(`#3901 ${name}: its symbols, its warnings, proved in VHDL and in Verilog`, async () => {
    for (const lang of ['vhdl', 'verilog']) {
      const v = await proved(wiredCircuit(parts, nets), lang);
      assert.deepEqual([v.r.errors, symbolsOf(v.r), v.r.warnings, v.diagnostics, v.compiled, v.status, v.warnings], [undefined, symbols, warnings, [], [], 'proved', []], lang);
    }
  });
}

test('#10126 a button to nothing: left out, its marker the schematic\'s own warning; its net at its pull\'s level', async () => {
  for (const lang of ['vhdl', 'verilog']) {
    const v = await proved(wiredCircuit([P, U('7404'), button(1, 'a'), PU, D], [VCC, GND, 'S1.2 R1.1 U1.1', 'U1.2 D1.1']), lang);
    assert.deepEqual([v.r.errors, symbolsOf(v.r), v.r.warnings, v.diagnostics, v.compiled, v.status, v.warnings], [undefined, { inv: 1, vcc: 1 }, [], ["warning: I/O marker 'a' is not connected"], [], 'proved', []], lang);
  }
});

// (a made-up chip of the shape of the analog switches', #9237: a contact its own pin 13 closes)
const SWITCH = { type: 'switch-ic', title: 'Analog switch', kind: 'ic', family: 'cmos', dip: 14, pins: [...Array(14)].map((_, k) => ({ n: String(k + 1), name: { 0: 'X', 1: 'Y', 6: 'GND', 12: 'C', 13: 'VCC' }[k] ?? `NC${k + 1}`, dir: { 0: 'sw', 1: 'sw', 6: 'gnd', 12: 'in', 13: 'vcc' }[k] ?? 'nc' })), contacts: [{ a: '1', b: '2', on: [[13, '1']] }] };
test('#3901 a chip whose contacts its own pins close: refused by its name when the logic reads it, a warning when nothing does', async () => {
  const base = PARTS['4011'], pins = base.pins.map((q) => { const w = SWITCH.pins[Number(q.n) - 1]; return { ...q, name: w.name, port: w.name.toLowerCase(), dir: w.dir }; });
  setProjectParts([{ ...base, ...SWITCH, gates: undefined, pins }]);
  try {
    const parts = [P, U('7404'), { id: 'U2', type: 'switch-ic' }, sw(1, 'a'), sw(2, 'c'), D], rails = [`${VCC} U2.14`, `${GND} U2.7`, 'S1.1 U1.1', 'S2.1 U2.13', 'U1.2 U2.1'];
    assert.deepEqual(await convert(wiredCircuit(parts, [...rails, 'U2.2 D1.1'])), { errors: ['U2 (Analog switch) cannot be converted, and the circuit\'s logic reads its pin Y'] });
    const r = await convert(wiredCircuit(parts, [...rails.slice(0, 4), 'U1.2 D1.1']));
    assert.deepEqual([r.errors, symbolsOf(r), r.warnings], [undefined, { inv: 1 }, ['U2 (Analog switch) is not converted: the schematic is the circuit\'s logic without it']]);
  } finally { setProjectParts([]); }
});

test('#9237 the library\'s chips of switches: each refused by its name when the logic reads it, a warning when nothing does', async () => {
  const chips = Object.values(PARTS).filter((d) => d.kind === 'ic' && d.contacts);
  assert.deepEqual(chips.map((d) => d.type).sort(), ['14529', '4016', '4051', '4052', '4053', '4066', '743861']);
  for (const d of chips) for (const lang of ['vhdl', 'verilog']) {
    const c = d.contacts[0], ins = d.pins.filter((q) => q.dir === 'in').map((q) => q.n), of = (dir) => d.pins.filter((q) => q.dir === dir).map((q) => `U1.${q.n}`).join(' ');
    const parts = [P, U(d.type), { id: 'U2', type: '7404' }, sw(1, 'a'), D, ...ins.map((_, k) => sw(k + 2, `c${k}`))];
    const nets = [`P1.1 U2.14 ${of('vcc')}`, `P1.2 U2.7 D1.2 ${of('gnd')}`, 'S1.1 U2.1 U2.3', ...ins.map((n, k) => `S${k + 2}.1 U1.${n}`), `U2.4 U1.${c.a}`];
    const y = d.pins.find((q) => q.n === c.b), what = `U1 (${d.title})`, on = (more) => convert({ ...wiredCircuit(parts, [...nets, more]), lang });
    assert.deepEqual(await on(`U1.${c.b} D1.1`), { errors: [`${what} cannot be converted, and the circuit's logic reads its pin ${y.name}`] }, `${d.type} ${lang}`);
    const r = await on('U2.2 D1.1');
    assert.deepEqual([r.errors, symbolsOf(r), r.warnings], [undefined, { inv: 1 }, [`${what} is not converted: the schematic is the circuit's logic without it`]], `${d.type} ${lang}`);
  }
});

test('#9237 the monostables: each refused by its name when the logic reads its pulse, a warning when nothing does', async () => {
  const chips = Object.values(PARTS).filter((d) => d.kind === 'ic' && d.pulse);
  assert.deepEqual(chips.map((d) => d.type).sort(), ['4098', '4528', '4538', '74121', '74122', '74123', '74221', '74AHCT123', '74HC123']);
  for (const d of chips) for (const lang of ['vhdl', 'verilog']) {
    const u = d.pulse.units[0], ins = d.pins.filter((q) => q.dir === 'in').map((q) => q.n), of = (dir) => d.pins.filter((q) => q.dir === dir).map((q) => `U1.${q.n}`).join(' ');
    const parts = [P, U(d.type), { id: 'U2', type: '7404' }, sw(1, 'a'), D, { id: 'R1', type: 'resistor', ohms: 10e3 }, { id: 'C1', type: 'capacitor', farads: 1e-8 }, ...ins.map((_, k) => sw(k + 2, `c${k}`))];
    const nets = [`P1.1 U2.14 R1.1 ${of('vcc')}`, `P1.2 U2.7 D1.2 ${of('gnd')}`, 'S1.1 U2.1', `R1.2 C1.1 U1.${u.rc}`, `C1.2 U1.${u.cx}`, ...ins.map((n, k) => `S${k + 2}.1 U1.${n}`)];
    const what = `U1 (${d.title})`, on = (y) => convert({ ...wiredCircuit(parts, [...nets, `${y} D1.1`]), lang });
    for (const n of [u.q, u.qn]) assert.deepEqual(await on(`U1.${n}`), { errors: [`${what} cannot be converted, and the circuit's logic reads its pin ${d.pins.find((q) => q.n === n).name}`] }, `${d.type} ${lang}`);
    const r = await on('U2.2');
    assert.deepEqual([r.errors, symbolsOf(r), r.warnings], [undefined, { inv: 1 }, [`${what} is not converted: the schematic is the circuit's logic without it`, 'C1 (Capacitor) is not converted: the schematic is the circuit\'s logic without it']], `${d.type} ${lang}`);
  }
});

const REFUSED = {
  'no LED': [[P, U('7404'), sw(1, 'a')], [VCC, 'P1.2 U1.7', 'S1.1 U1.1'], ['the circuit \'bench\' has no LED nor display: a schematic of it would have no output']],
  'an IC with no supply (Check Circuit\'s error)': [[P, U('7404'), sw(1, 'a'), D], ['P1.2 D1.2', 'S1.1 U1.1', 'U1.2 D1.1'],
    ['U1 (7404) is not powered: its VCC (pin 14) is not on the supply\'s + and its GND (pin 7) is not on the supply\'s −']],
  'contacts in series': [[P, U('7404'), button(1, 'a'), button(2, 'b'), PU, D], [VCC, `${GND} S1.1`, 'S1.2 S2.1', 'S2.2 R1.1 U1.1', 'U1.2 D1.1'],
    ['S2 joins two nets that no output nor supply drives itself (S1 pin 2 (2), S2 pin 1 (1); U1 pin 1 (1A), S2 pin 2 (2), R1 out): contacts in series cannot be converted']],
  // (a net with one pin on it that two contacts may join at once, #10126: a keypad's column, nothing on it)
  'contacts in series through a keypad\'s open column': [[P, U('7404'), { id: 'K1', type: 'keypad-4x4' }, PU, D], [VCC, `${GND} K1.1`, 'K1.2 R1.1 U1.1', 'U1.2 D1.1'],
    ['K1 joins two nets that no output nor supply drives itself (U1 pin 1 (1A), K1 R2, R1 out; K1 C1): contacts in series cannot be converted']],
  'a part the logic reads': [[P, U('7404'), { id: 'R1', type: 'potentiometer' }, D], [`${VCC} R1.1`, `${GND} R1.3`, 'R1.2 U1.1', 'U1.2 D1.1'],
    ['R1 (Potentiometer) cannot be converted, and the circuit\'s logic reads its pin W']],
  'a transceiver on a buffer\'s net, its enable switched': [[P, U('74245'), { id: 'U2', type: '74125' }, { id: 'U3', type: '7404' }, sw(1, 'a'), sw(2, 'b'), sw(3, 'en_n'), PU, D],
    ['P1.1 U1.20 U1.1 U2.14 U3.14', 'P1.2 U1.10 U2.7 U3.7 D1.2', 'S1.1 U1.2', 'S2.1 U2.2', 'S3.1 U1.19 U3.1', 'U3.2 U2.1', 'U1.18 U2.3 R1.1 D1.1'],
    ['U1 (Octal bus transceiver, 3-state outputs) drives its pins both ways: only one with its direction and enable fixed (on the supply) is converted']],
  'a transceiver both ways': [[P, U('74245'), sw(1, 'a'), sw(2, 'd'), D], ['P1.1 U1.20', 'P1.2 U1.10 U1.19 D1.2', 'S2.1 U1.1', 'S1.1 U1.2', 'U1.18 D1.1'],
    ['U1 (Octal bus transceiver, 3-state outputs) drives its pins both ways: only one with its direction and enable fixed (on the supply) is converted']],
};
for (const [name, [parts, nets, errors]] of Object.entries(REFUSED)) test(`#3901 refused: ${name}`, async () => { assert.deepEqual(await convert(wiredCircuit(parts, nets)), { errors }); });

test('#3901 the layout: the input markers left of the gates, the output markers right of them, no two symbols on one place', async () => {
  const r = await convert(msiBench('74138')), xs = (f) => r.doc.ports.filter(f).map((p) => p.x), at = r.doc.symbols.map((s) => s.x);
  assert.ok(Math.max(...xs((p) => p.dir === 'in')) < Math.min(...at), 'the inputs left');
  assert.ok(Math.min(...xs((p) => p.dir === 'out')) > Math.max(...at), 'the outputs right');
  assert.equal(new Set(r.doc.symbols.map((s) => `${s.x},${s.y}`)).size, r.doc.symbols.length);
});

test('#3901 an IC with no palette symbol: a module of its own beside the schematic, one for all of its kind; its file there used, another\'s name left', async () => {
  const m = msiBench('74161'), r = await convert(m, { dir: 'src' });
  assert.deepEqual(r.modules.map((x) => [x.name, x.path, x.made, x.chip]), [['sn74ls161', 'src/sn74ls161.vhd', true, 'SN74LS161']]);
  const lib = compile([{ path: 'src/sn74ls161.vhd', text: r.modules[0].text }]);
  assert.deepEqual([lib.errors, [...lib.modules.values()].map((x) => x.name)], [[], ['sn74ls161']]);
  const again = await convert(m, { taken: new Set(['sn74ls161']), textOf: (f) => (f === 'src/sn74ls161.vhd' ? r.modules[0].text : null) });
  assert.deepEqual(again.modules.map((x) => [x.name, x.made]), [['sn74ls161', false]]);
  const other = await convert(m, { taken: new Set(['sn74ls161']), textOf: (f) => (f === 'src/sn74ls161.vhd' ? '-- mine' : null) });
  assert.deepEqual(other.modules.map((x) => [x.name, x.path, x.made]), [['sn74ls161_2', 'src/sn74ls161_2.vhd', true]]);
});

test('#3901 the messages in Portuguese', async () => {
  globalThis.localStorage = { getItem: () => 'pt', setItem: () => {} };
  const { lateDictionaries, t } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const all = [...Object.values(DRAWN).flatMap((x) => x[3]), ...Object.values(REFUSED).flatMap((x) => x[2]), 'S1 joins two nets both driven (U1 1Y; U2 1Y): a contact on an open collector\'s line cannot be converted', 'X1 (adder): its module \'adder\' is not in the project',
    'Circuit \'bench.circ.json\' -> schematic src/bench_sch.sch.json (module \'bench_sch\', 9 palette symbols and 1 module symbol; not linked to the circuit).', 'src/sn74ls161.vhd written: the SN74LS161\'s logic, the module of its symbol.',
    'basys2/: the FPGA\'s folder made, its constraints file basys2/constraints/top.ucf empty, so the root\'s src/ is the bench\'s (#8939)'];
  for (const s of all) assert.notEqual(t(s), s, s);
  assert.equal(t('C1 (Capacitor) is not converted: the schematic is the circuit\'s logic without it'), 'C1 (Condensador) não é convertido: o esquemático é a lógica do circuito sem ele');
  assert.equal(t('the net of U1 pin 2 (1B) is floating: the schematic reads it high (VCC)'), 'a rede de U1 pino 2 (1B) está a flutuar: o esquemático lê-a a 1 (VCC)');
  assert.equal(t('the net of U1 pin 2 (1B) is floating: the schematic reads it high (VCC), where a CMOS input reads X'), 'a rede de U1 pino 2 (1B) está a flutuar: o esquemático lê-a a 1 (VCC), onde uma entrada CMOS lê X');
});

// one IC of each kind (test/circuit-to-sch-equiv.test.js: the examples)
test('#3901 one IC of each kind, proved: gates, open collectors, three-state buffers, AND-OR-INVERT, flip-flops, decoder, multiplexer, adder, modules', async () => {
  // (a flip-flop's clear and preset both used: Yosys's model of it, the circuit's side the same)
  const ASYNC = /^Complex async reset for dff `\\(d_)?u1\.\w+'\.$/i;
  const kinds = [[icBench('7400'), { nand2: 4 }], [icBench('7401'), null], [icBench('74125'), null], [icBench('7451'), null], [msiBench('7474'), null], [msiBench('7476'), null],
    [msiBench('74138'), null], [msiBench('74151'), null], [msiBench('74283'), null], [msiBench('74161'), null], [msiBench('74173'), null]];
  for (const [m, symbols] of kinds) for (const lang of ['vhdl', 'verilog']) {
    const v = await proved(m, lang), id = `${m.parts[0].type} ${lang}`;
    if (symbols) assert.deepEqual(symbolsOf(v.r), symbols, id);
    const both = ['7474', '7476'].includes(m.parts[0].type);
    if (both) assert.ok(v.warnings.length && v.warnings.every((w) => ASYNC.test(w)), `${id} ${v.warnings}`);
    assert.deepEqual([v.r.errors, v.r.warnings, v.diagnostics, v.compiled, v.status, both ? [] : v.warnings], [undefined, [], [], [], 'proved', []], `${id} ${v.why}`);
  }
});

test('#3901 every IC of the library that has no gates: its module compiles, elaborates and is checked with no message, in VHDL and in Verilog', () => {
  const ics = Object.values(PARTS).filter((d) => d.kind === 'ic' && !d.gates && !d.contacts && !d.pulse), said = [];   // (the chips of switches and the monostables are refused, above)
  assert.ok(ics.length > 100, `${ics.length} ICs`);
  for (const d of ics) for (const lang of ['vhdl', 'verilog']) {
    const name = moduleIcName(d), lib = compile([{ path: `${name}${lang === 'verilog' ? '.v' : '.vhd'}`, text: moduleIcHdl(d, name, lang) }]), e = elaborate(lib, name);
    for (const x of [...lib.errors, ...(e.diags ?? []), ...designChecks(lib, e, { lint: true })]) said.push(`${d.type} ${lang}: ${x.message}`);
    if (!e.top) said.push(`${d.type} ${lang}: not elaborated`);
  }
  assert.deepEqual(said, []);
});

test('#3901 a chip of the project\'s module: its symbol, its buses joined and split, proved against its equations; its module missing', async () => {
  const INC = { vhdl: { path: 'src/inc.vhd', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\nentity inc is port (d : in std_logic_vector(1 downto 0); en : in std_logic; q : out std_logic_vector(1 downto 0); z : out std_logic); end entity;\narchitecture rtl of inc is begin\n  q <= std_logic_vector(unsigned(d) + 1) when en = \'1\' else d;\n  z <= \'1\' when d = "00" else \'0\';\nend architecture;\n' },
    verilog: { path: 'src/inc.v', text: 'module inc (input [1:0] d, input en, output [1:0] q, output z);\n  assign q = en ? d + 2\'d1 : d;\n  assign z = d == 2\'b00;\nendmodule\n' } };
  const REF = { path: 'ref.v', lang: 'verilog', text: 'module bench (input d1, d0, en, output q1, q0, z);\n  assign q1 = d1 ^ (d0 & en), q0 = d0 ^ en, z = ~d1 & ~d0;\nendmodule\n' };
  try {
    for (const lang of ['vhdl', 'verilog']) {
      const src = { ...INC[lang], lang }, modules = modulesFromLibrary(compile([src]), { sources: { [src.path]: src.text } });
      setModuleParts(moduleParts(modules, { sources: { [src.path]: src.text } }).defs);
      const pin = (name) => `U1.${partDef('module:inc').pins.find((q) => q.name === name).n}`;
      const m = { ...wiredCircuit([P, U('module:inc'), sw(1, 'd1'), sw(2, 'd0'), sw(3, 'en'), ...['q1', 'q0', 'z'].map((label, k) => ({ id: `D${k + 1}`, type: 'led', label }))],
        ['P1.2 D1.2 D2.2 D3.2', `S1.1 ${pin('d[1]')}`, `S2.1 ${pin('d[0]')}`, `S3.1 ${pin('en')}`, `D1.1 ${pin('q[1]')}`, `D2.1 ${pin('q[0]')}`, `D3.1 ${pin('z')}`]), lang };
      const r = await convert(m, { modules });
      assert.deepEqual([r.errors, symbolsOf(r), r.warnings, r.modules], [undefined, { 'module inc': 1, busjoin: 1, slice: 2 }, [], []], lang);
      const g = generateHdl(normalizeDoc(r.doc), { lang, modules }), sources = [src, { path: `src/bench_sch${lang === 'verilog' ? '.v' : '.vhd'}`, text: g.code, lang }];
      assert.deepEqual([g.diagnostics, compile(sources).errors], [[], []], lang);
      const v = await verifyEquivalence(sources, { top: 'bench_sch', reference: 'bench', referenceSources: [REF], depth: 8, run: yosysNode });
      assert.deepEqual([v.status, v.warnings ?? []], ['proved', []], lang);
      assert.deepEqual(await convert(m, { modules: {} }), { errors: ['U1 (inc): no module \'inc\' in the project'] });
    }
  } finally { setModuleParts([]); }
});
