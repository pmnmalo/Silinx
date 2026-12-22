// The ICs with a second supply (#9236, core/circuit-supply.js): the 4009's, 4010's and 4504's VCC beside their VDD. Each
// works only while both are on the supply's +: Check Circuit names the pin that is not, the engine and the HDL's model
// (VHDL and Verilog) release its outputs. KiCad's symbols of them (their pins written here, as KiCad 9.0.0's) behave as
// them; its 7454, whose output is not where the datasheet has it, is drawn only and its Part info says why.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, setProjectParts } from '../core/circuit-parts.js';
import { poweredHdl } from '../core/circuit-supply.js';
import { checkCircuit } from '../core/circuit-check.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { partInfo } from '../core/circuit-part-info.js';
import { partDatasheet, datasheetLines } from '../core/part-datasheet.js';
import { kicadPartsOf, partOfNumber } from '../core/circuit-kicad.js';
import { CATALOGUE } from '../core/kicad-catalogue-data.js';
import { CIRCUIT_PT } from '../web/js/i18n-circuit.js';
import { icBench, msiBench } from './circuit-helpers.mjs';

const messages = (m) => checkCircuit(m).map((e) => `${e.severity}: ${e.message}`);
// (the wire that ends on a pin of U1, taken off)
const without = (m, n) => { const q = PARTS[m.parts[0].type].pins.find((x) => x.n === n); return { ...m, wires: m.wires.filter((w) => !w.points.some(([x, y]) => x === q.dx && y === q.dy)) }; };

test('#9236 an IC\'s supply: the conditions of one pair, of two VCC', () => {
  const port = (p) => p.name.toLowerCase();
  assert.deepEqual(poweredHdl(PARTS['7400'], port), { vhdl: "vcc = '1' and gnd = '0'", verilog: "(vcc === 1'b1) && (gnd === 1'b0)", vhdlOut: 'vcc and not gnd', verilogOut: 'vcc & ~gnd' });
  assert.deepEqual(poweredHdl(PARTS['4504'], port), { vhdl: "vcc = '1' and vdd = '1' and vss = '0'", verilog: "(vcc === 1'b1) && (vdd === 1'b1) && (vss === 1'b0)", vhdlOut: 'vcc and vdd and not vss', verilogOut: 'vcc & vdd & ~vss' });
});

test('#9236 a level shifter with one of its supplies open: Check names it, its outputs are released', () => {
  for (const type of ['4009', '4010', '4504']) {
    const full = icBench(type, { name: `s${type}` });
    assert.deepEqual(messages(full), [], type);
    for (const [n, name] of [[1, 'VCC'], [16, 'VDD']]) {
      const m = without(full, n);
      assert.deepEqual(messages(m), [`error: U1 (${type}) is not powered: its ${name} (pin ${n}) is not on the supply's +`]);
      const sim = createCircuitSim(m);
      sim.run();
      assert.ok(Object.values(sim.outputs()).every((v) => v !== '1'), `${type}: nothing lit without ${name}`);
    }
  }
});

test('#9236 the 4504\'s SELECT at 0 and at 1: the same logic, the engine and the HDL\'s top the same', () => {
  const run = (mode) => { const m = icBench('4504', { name: 'sel', mode }), sim = createCircuitSim(m); assert.deepEqual(messages(m), []); return [0, 1].map((v) => { for (let k = 1; k <= 6; k++) sim.set(`S${k}a`, v === 1); sim.run(); return Object.values(sim.outputs()).join(''); }); };
  assert.deepEqual([run('+'), run('-')], [['000000', '111111'], ['000000', '111111']]);
});

test('#9236 the 4504\'s SELECT open: warned, as a CMOS input; no gate used: not', () => {
  const m = without(icBench('4504', { name: 'sel' }), 13);
  assert.deepEqual(messages(m), ['warning: U1 pin 13 (SELECT) is floating: a CMOS input reads X']);
});

test('#9236 the simulation model of an IC with two supplies, VHDL and Verilog: Z while one of them is off; no warnings', () => {
  for (const type of ['4009', '4010', '4504']) {
    for (const lang of ['vhdl', 'verilog']) {
      const file = lang === 'vhdl' ? 'dut.vhd' : 'dut.v', code = generateCircuit(icBench(type, { name: 'top' }), lang).code;
      const lib = compile([{ path: file, text: code }]), d = elaborate(lib, 'top');
      assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => e.message), [], `${type} ${lang}`);
      const name = /(?:entity|module)\s+(top_\w+)/i.exec(code)[1];
      const tb = ['`timescale 1ns / 1ps', 'module tb;', '  reg vcc, vdd, a; wire y;', `  ${name} u (.vcc(vcc), .vdd(vdd), .vss(1'b0), .a1(a), .y1(y), ${[2, 3, 4, 5, 6].map((k) => `.a${k}(1'b0), .y${k}()`).join(', ')}${type === '4504' ? ", .sel(1'b1)" : ''});`,
        '  initial begin', ...[[1, 1, 1], [1, 1, 0], [0, 1, 1], [1, 0, 1], [1, 1, 1]].map(([c, v, a]) => `    vcc = ${c}; vdd = ${v}; a = ${a}; #400 $display("%b", y);`), '    $finish;', '  end', 'endmodule'].join('\n');
      const r = simulate([{ path: file, text: code }, { path: 'tb.v', text: tb }], 'tb', { until: 1e7 });
      assert.deepEqual(r.errors, [], `${type} ${lang}`);
      assert.deepEqual(r.sim.log.map((e) => String(e.text).trim()).filter((x) => /^[01xz]$/.test(x)), type === '4009' ? ['0', '1', 'z', 'z', '0'] : ['1', '0', 'z', 'z', '1'], `${type} ${lang}`);
    }
  }
});

test('#9236 the 4056, its two pins on the supply\'s − (VSS, VEE): with one open Check names it, its segments are dark; why in its Part info', () => {
  const full = msiBench('4056', { name: 'lcd' });
  assert.deepEqual(messages(full), []);
  for (const [n, name] of [[7, 'VEE'], [8, 'VSS']]) {
    const m = without(full, n);
    assert.deepEqual(messages(m), [`error: U1 (4056) is not powered: its ${name} (pin ${n}) is not on the supply's −`]);
    const sim = createCircuitSim(m);
    sim.set('S1', true);   // (STROBE high, digit 0: six segments lit once powered)
    sim.run();
    assert.ok(Object.values(sim.outputs()).every((v) => v !== '1'), `nothing lit without ${name}`);
  }
  const info = partInfo('4056');
  assert.equal(info.power, 'VDD 16, VEE 7, VSS 8');
  assert.match(info.note, /VEE \(pin 7\)/);
  assert.match(CIRCUIT_PT[info.note], /VEE \(pino 7\)/);
});

// a KiCad library of one symbol, its pins 'n:name:type'
const symbol = (name, filter, pins) => `(kicad_symbol_lib (version 20231120) (generator "test")
  (symbol "${name}" (property "Reference" "U" (at 0 0 0)) (property "Value" "${name}" (at 0 0 0)) (property "Footprint" "" (at 0 0 0)) (property "ki_fp_filters" "${filter}" (at 0 0 0))
    (symbol "${name}_1_1" ${pins.map((p) => { const [n, nm, t] = p.split(':'); return `(pin ${t} line (at 0 0 0) (length 2.54) (name "${nm}") (number "${n}"))`; }).join(' ')})))`;
const kicadPart = (name, filter, pins) => { const r = kicadPartsOf({ 'parts/t.kicad_sym': symbol(name, filter, pins) }); assert.deepEqual([r.errors, r.skipped], [[], []]); return r; };
const hex16 = ['2', '4', '6', '10', '12', '15'].map((n) => `${n}::output`).concat(['3', '5', '7', '9', '11', '14'].map((n) => `${n}::input`));

test('#9236 KiCad\'s symbols behave: the 4009 and 4010 (15 pins), 4504, 40106, 74LCX07, SN74LV4T125', () => {
  assert.deepEqual(['4009', 'CD4010BE', 'CD4504B', '40106', 'HEF40106B', '74LCX07', 'SN74LV4T125', 'SN74LV4T125PW'].map(partOfNumber), ['4009', '4010', '4504', '40106', '40106', '7407', '74125', '74125']);
  const supply = ['1:VCC:power_in', '8:VSS:power_in', '16:VDD:power_in'];
  for (const [name, more] of [['4009', []], ['4010', []], ['4504', ['13:Select:input']]]) {
    const r = kicadPart(name, 'DIP?16*', [...supply, ...hex16, ...more]);
    assert.deepEqual([r.defs[0].behaves, r.defs[0].pins.length, r.notes], [name, 16, []], name);
  }
  assert.deepEqual(['kicad-4xxx/4009', 'kicad-4xxx/4010', 'kicad-4xxx/4504', 'kicad-4xxx/40106', 'kicad-74xx/74LCX07', 'kicad-74xx/SN74LV4T125', 'kicad-74xx/7454'].map((id) => CATALOGUE.find((e) => e.id === id).as),
    ['4009', '4010', '4504', '40106', '7407', '74125', null]);
});

test('#9236 KiCad\'s 7454, its output not where its datasheet has it: drawn only, why in its Part info, in English and in Portuguese', () => {
  const r = kicadPart('7454', 'DIP*W7.62mm*', ['1', '2', '3', '4', '5', '9', '10', '13'].map((n) => `${n}::input`).concat(['6::output', '7:GND:power_in', '14:VCC:power_in']));
  assert.deepEqual([r.defs[0].kind, r.defs[0].behaves], ['drawn', null]);
  assert.deepEqual(r.notes, ["parts/t.kicad_sym: 7454: its part number is the 7454's but its pin 11 is missing (the 7454's H): drawn only"]);
  setProjectParts(r.defs);
  const info = partInfo(r.defs[0].type);
  assert.equal(info.about, 'Drawn only: not simulated, its pins drive nothing.');
  assert.match(info.note, /^KiCad's 7454 symbol is not the chip of its datasheet: it has its output on pin 6, /);
  assert.ok(datasheetLines(partDatasheet(r.defs[0].type)).includes(info.note));
  assert.match(CIRCUIT_PT[info.note], /^O símbolo 7454 do KiCad não é o circuito da sua folha de dados/);
  for (const t of ['4009', '4010', '4504']) assert.match(CIRCUIT_PT[partInfo(t).note], /^Duas alimentações: /, t);
  setProjectParts([]);
});
