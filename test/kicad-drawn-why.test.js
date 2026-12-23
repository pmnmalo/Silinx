// Why a logic IC of KiCad's libraries is drawn only (core/kicad-drawn-why.js, #9236): KiCad's symbols whose pins are not
// their datasheet's or cannot be the chip's, said in their Part info in English and in Portuguese, the library's own IC of that number behaving;
// the counters' symbols that behave (the 74LV8154, the CD4033B with its subscripted supply names).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { kicadPartsOf, partOfNumber } from '../core/circuit-kicad.js';
import { PARTS, setProjectParts } from '../core/circuit-parts.js';
import { partInfo } from '../core/circuit-part-info.js';
import { drawnWhy } from '../core/kicad-drawn-why.js';
import { CATALOGUE } from '../core/kicad-catalogue-data.js';
import { importCataloguePart } from '../core/kicad-catalogue.js';
import { readKicadSymDir } from '../core/kicad-sym.js';
import { checkCircuit } from '../core/circuit-check.js';
import { CIRCUIT_PT } from '../web/js/i18n-circuit.js';
import { msiBench } from './circuit-helpers.mjs';

// a KiCad library of one symbol, its pins 'n:name:type'
const symbol = (name, filter, pins) => `(kicad_symbol_lib (version 20231120) (generator "test")
  (symbol "${name}" (property "Reference" "U" (at 0 0 0)) (property "Value" "${name}" (at 0 0 0)) (property "Footprint" "" (at 0 0 0)) (property "ki_fp_filters" "${filter}" (at 0 0 0))
    (symbol "${name}_1_1" ${pins.map((p) => { const [n, nm, t] = p.split(':'); return `(pin ${t} line (at 0 0 0) (length 2.54) (name "${nm}") (number "${n}"))`; }).join(' ')})))`;
const kicadPart = (name, filter, pins) => { const r = kicadPartsOf({ 'parts/t.kicad_sym': symbol(name, filter, pins) }); assert.deepEqual([r.errors, r.skipped], [[], []]); return r; };
const PINS_4060 = ['1:Q12:output', '2:Q13:output', '3:Q14:output', '4:Q6:output', '5:Q5:output', '6:Q7:output', '7:Q4:output', '8:VSS:power_in', '9:~{Φ0}:input', '10:Φ0:input', '11:~{Φ1}:input', '12:CLR:input',
  '13:Q9:output', '14:Q8:output', '15:Q10:output', '16:VDD:power_in'];
const PINS_293 = ['10:Cp0:input', '11:Cp1:input', '3:Ms2:input', '1:Ms1:input', '12:Mr1:input', '13:Mr2:input', '14:VCC:power_in', '7:GND:power_in', '9:Q0:output', '5:Q1:output', '4:Q2:output', '8:Q3:output'];

test('#9236 KiCad\'s 4060, 74HC4060 and 74LS293, their pins not their datasheet\'s: drawn only, why in their Part info', () => {
  const pt = /^Os? símbolos? .* do KiCad não (?:é|são) o circuito da sua folha de dados: /;
  for (const [name, own, pins, note, why] of [
    ['4060', '4060', PINS_4060, "its pin 9 (Φ0) is input, the 4060's pin 9 (φO̅) out", /they have pins 9 and 10 as inputs, .* those two pins corrected, behave\.$/],
    ['74HC4060', '4060', PINS_4060, "its pin 9 (Φ0) is input, the 4060's pin 9 (φO̅) out", /they have pins 9 and 10 as inputs, .* those two pins corrected, behave\.$/],
    ['74LS293', '74293', PINS_293, "its pin 1 (Ms1) is input, the 74293's pin 1 (NC) nc", /with set inputs on pins 1 and 3, .* The library's 74293 behaves\.$/]]) {
    const r = kicadPart(name, 'DIP?16*', pins);
    assert.deepEqual([r.defs[0].kind, r.defs[0].behaves, r.notes], ['drawn', null, [`parts/t.kicad_sym: ${name}: its part number is the ${own}'s but ${note}: drawn only`]], name);
    assert.equal(partOfNumber(name), own);
    assert.equal(PARTS[own].kind, 'ic');
    setProjectParts(r.defs);
    const info = partInfo(r.defs[0].type);
    assert.match(info.note, why, name);
    assert.match(CIRCUIT_PT[info.note], pt, name);
    setProjectParts([]);
  }
  assert.equal(drawnWhy({ value: 'R', symbol: 'R' }), null);
  assert.equal(drawnWhy(null), null);
});

test('#9236 KiCad\'s 74LS385, two of its adders\' sums inputs, two outputs: drawn only, why in its Part info; the library has no 74385', () => {
  const r = kicadPart('74LS385', 'DIP?20*', ['1:Clk:input', '2:1S:input', '3:1S/A:input', '4:1B:input', '5:1A:input', '6:2A:input', '7:2B:input', '8:2S/A:input', '9:2S:input', '10:GND:power_in', '11:Clr:input', '12:3S:output',
    '13:3S/A:output', '14:3B:output', '15:3A:output', '16:4A:output', '17:4B:output', '18:4S/A:output', '19:4S:output', '20:VCC:power_in']);
  assert.deepEqual([r.defs[0].kind, r.defs[0].behaves, PARTS['74385']], ['drawn', null, undefined]);
  setProjectParts(r.defs);
  const { note } = partInfo(r.defs[0].type);
  assert.match(note, /two \(pins 2 and 9\) as inputs and two \(pins 12 and 19\) as outputs/);
  assert.match(CIRCUIT_PT[note], /^O símbolo 74LS385 do KiCad não pode ser o circuito: /);
  setProjectParts([]);
});

test('#9237 the PLL and the oscillators: drawn only in the catalogue, why in both languages', () => {
  for (const [value, why] of [['4046', /^A phase-locked loop: /], ['4047', /^A multivibrator that oscillates by itself/], ['74LS629', /^Two voltage-controlled oscillators: /]]) {
    const e = CATALOGUE.find((x) => x.value === value && /^kicad-(74xx|4xxx)$/.test(x.library));
    assert.equal(e.as, null, value);
    assert.match(drawnWhy({ value, symbol: value }), why);
    assert.match(CIRCUIT_PT[drawnWhy({ value, symbol: value })], /não (?:é|são) simulados?/, value);
  }
});

test('#9236 the catalogue\'s: the 7454, 74LS293 and 74LS385 drawn only; those that behave: the 4060 and 74HC4060 (their pins corrected), the 74LV8154, the CD4033B (V_{SS}, V_{DD})', () => {
  const as = (value) => CATALOGUE.find((e) => e.value === value && /^kicad-(74xx|4xxx)$/.test(e.library))?.as;
  assert.deepEqual(['7454', '4060', '74HC4060', '74LS293', '74LS385', '74LV8154', 'CD4033B', '74LS249', '74LS398', '74LS399', '74469', '4056'].map(as),
    [null, '4060', '4060', null, null, '748154', '4033', '74249', '74398', '74399', '74469', '4056']);
  const r = kicadPart('CD4033B', 'DIP*W7.62mm*', ['1:CLOCK:input', '2:CLOCK_INHIBIT:input', '3:RIPPLE_BLANKING_IN:input', '4:RIPPLE_BLANKING_OUT:output', '5:CARRY_OUT:output', '6:f:output', '7:g:output', '8:V_{SS}:power_in',
    '9:d:output', '10:a:output', '11:e:output', '12:b:output', '13:c:output', '14:LAMP_TEST:input', '15:RESET:input', '16:V_{DD}:power_in']);
  assert.deepEqual([r.defs[0].behaves, r.notes], ['4033', []]);
});

test('#9236 the catalogue\'s 4060 and 74HC4060: pins 9 and 10 the oscillator\'s outputs by its Silinx.Pins, KiCad\'s own pins kept in the file; Check clean, digital use only', async () => {
  for (const name of ['4060', '74HC4060']) {
    const e = CATALOGUE.find((x) => x.value === name), lib = symbol(name, 'DIP*W7.62mm*', PINS_4060), url = 'https://raw.githubusercontent.com/example/lib/v1/symbols/t.kicad_sym';
    assert.equal(e.types, '9 output, 10 output');
    const catalogue = { CATALOGUE: [e], CATALOGUE_LIBRARIES: { [e.library]: { name: 'Test', version: '1', licence: 'CC-BY-4.0', author: 'Test', url, file: 't.kicad_sym', sha256: createHash('sha256').update(lib).digest('hex') } } };
    const files = {}, P = { fileTree: async () => Object.keys(files), readFile: async (_n, p) => files[p], writeFile: async (_n, p, t) => { files[p] = t; } };
    const { type } = await importCataloguePart(P, 'p', e.id, async () => lib, { catalogue });
    // (the file written: KiCad's symbol, its pins 9 and 10 inputs as KiCad gives them, and the property)
    const [text] = Object.values(files), [s] = readKicadSymDir([{ name: `${name}.kicad_sym`, text }]).symbols;
    assert.deepEqual([s.properties['Silinx.Pins'], s.pins.filter((p) => ['9', '10'].includes(p.number)).map((p) => p.type)], ['9 output, 10 output', ['input', 'input']]);
    const r = kicadPartsOf(files);
    assert.deepEqual([r.defs.map((d) => [d.type, d.behaves, d.how]), r.skipped, r.notes, r.errors], [[[type, '4060', 'part number']], [], [], []]);
    // (on the bench: its outputs on pins 9 and 10 open, then lit; no warning of an input floating)
    setProjectParts(r.defs);
    assert.deepEqual(checkCircuit(msiBench(type, { name: 'osc' })).map((x) => x.message), []);
    const bare = msiBench(type, { name: 'osc' }), at = new Set(PARTS['4060'].pins.filter((p) => p.n === 9 || p.n === 10).map((p) => `${p.dx},${p.dy}`));
    bare.wires = bare.wires.filter((w) => !w.points.some((p) => at.has(p.join(','))));
    assert.deepEqual(checkCircuit(bare).map((x) => x.message).filter((x) => /U1|pin (?:9|10)\b/.test(x)), []);
    const { note } = partInfo(type);
    assert.match(note, /^Digital only: its clock goes on φI̅ \(pin 11\)/);
    assert.match(CIRCUIT_PT[note], /^Só digital: /);
    setProjectParts([]);
  }
});

test('#9236 a Silinx.Pins that names no pin of the symbol, or no type of pin: no part, its reason', () => {
  for (const bad of ['99 output', '9 loud', '9']) {
    const r = kicadPartsOf({ 'parts/t.kicad_sym': symbol('4060', 'DIP?16*', PINS_4060).replace('(property "Value"', `(property "Silinx.Pins" "${bad}" (at 0 0 0)) (property "Value"`) });
    assert.deepEqual([r.defs, r.skipped], [[], [{ type: 'parts/t.kicad_sym#4060', reason: `its Silinx.Pins '${bad}' is not a pin of it and a type of pin (9 output)` }]]);
  }
});
