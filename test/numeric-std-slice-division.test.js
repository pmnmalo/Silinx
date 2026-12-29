// numeric_std's /, mod and rem of a signed slice whose length is known only at run time (g(h downto 0)) and an integer (#11214): the
// integer was compared with the longest the slice can be, and the result cut without its sign. The reference is GHDL 6.1.0's
// ieee.numeric_std (the same table in VHDL-93 and in VHDL-2008): test/fixtures/numeric-std-slice-division.txt, a row for each operation,
// integer and length (1 to 4), its values for the slice's bits 0, 1, 2… (from 1 where the slice is the divisor).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { designOf, diffCycles } from './compiled-diff.js';
import { checkCModel } from './corpus/writers-c-model.mjs';
import { noCC } from './c-helpers.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const TEXT = { 's/i': 'g(h downto 0) / #', 'i/s': '# / g(h downto 0)', smodi: 'g(h downto 0) mod #', imods: '# mod g(h downto 0)', sremi: 'g(h downto 0) rem #', irems: '# rem g(h downto 0)' };
const OPS = Object.keys(TEXT), ROWS = new Map();
for (const l of fs.readFileSync(new URL('fixtures/numeric-std-slice-division.txt', import.meta.url), 'utf8').trim().split(/\r?\n/)) {
  const [key, vals] = l.split(': ');
  ROWS.set(key, vals.split(' ').map(Number));
}
const INTS = [...new Set([...ROWS.keys()].map(k => Number(k.split(' ')[1])))];
/** The value of the operation op by the integer `by` of the slice of `len` bits x; undefined where it divides by 0. */
const valueOf = (op, by, len, x) => (/^i/.test(op) ? ROWS.get(`${op} ${by} ${len}`)[x - 1] : ROWS.get(`${op} ${by} ${len}`)[x]);

const entity = (exprs, ports = '', h = 'h : in integer range 0 to 3') => `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity t is
  port (g : in signed(3 downto 0); ${h}${ports};
        ${exprs.map((_, i) => `y${i} : out signed(3 downto 0)`).join('; ')});
end entity;
architecture rtl of t is
begin
${exprs.map((x, i) => `  y${i} <= resize(${x}, 4);`).join('\n')}
end architecture;
`;
const src = text => [{ path: 't.vhd', lang: 'vhdl', text }];
const SLICES = [0, 1, 2, 3].flatMap(h => Array.from({ length: 2 ** (h + 1) }, (_, x) => ({ h, g: x })));

/** The outputs of the design for each input, and its messages. */
function run(files, inputs, n) {
  const d = designOf(files, 't'), port = new Map(d.top.ports.map(p => [p.name.toLowerCase(), p.sig])), sim = new Simulator(d, {});
  const rows = inputs.map((v, k) => {
    for (const [name, x] of Object.entries(v)) { const { w, s } = port.get(name).val; sim.force(port.get(name), V.withSign(V.fromInt(BigInt.asUintN(w, BigInt(x)), w, false), !!s)); }
    sim.run((k + 1) * 1000);
    return Array.from({ length: n }, (_, i) => Number(V.toBig(port.get(`y${i}`).val)));
  });
  return { rows, messages: [...d.lib.errors, ...d.diags, ...sim.log].map(m => m.message ?? m.text) };
}

test('#11214 the issue\'s cases, and what a slice of the same bits and a fixed length gives', () => {
  const r = run(src(entity(['g(h downto 0) mod 5', 'g(h downto 0) / 2', '3 / g(h downto 0)', 'g(1 downto 0) mod 5', 'g(1 downto 0) / 2', '3 / g(1 downto 0)'])), [{ g: 0b1010, h: 1 }], 6);
  assert.deepEqual(r, { rows: [[1, 0, -1, 1, 0, -1]], messages: [] });
});

test('#11214 a constant integer: GHDL\'s values in the simulator and in the compiled one, no warnings', async () => {
  const consts = INTS.filter(i => i !== -2147483648).flatMap(by => OPS.map(op => ({ op, by })));   // (VHDL has no literal of -2 ** 31)
  const files = src(entity(consts.map(({ op, by }) => TEXT[op].replace('#', by < 0 ? `(${by})` : by)))), r = run(files, SLICES, consts.length), wrong = [];
  assert.deepEqual(r.messages, []);
  SLICES.forEach(({ h, g }, k) => consts.forEach(({ op, by }, i) => {
    const want = valueOf(op, by, h + 1, g);
    if (want !== undefined && r.rows[k][i] !== want) wrong.push(`${op} ${by}, ${h + 1} bits, ${g}: ${r.rows[k][i]}, not ${want}`);
  }));
  assert.deepEqual(wrong.slice(0, 12), [], `${wrong.length} wrong`);
  assert.deepEqual((await diffCycles(files, 't', { cycles: SLICES.length, inputs: k => SLICES[k] })).mismatches, []);
});

test('#11214 an integer that is no constant: GHDL\'s values in the simulator and in the compiled one, no warnings', async () => {
  const files = src(entity(OPS.map(op => TEXT[op].replace('#', 'i')), '; i : in integer')), inputs = INTS.flatMap(i => SLICES.map(v => ({ ...v, i }))), r = run(files, inputs, OPS.length), wrong = [];
  assert.deepEqual(r.messages, []);
  inputs.forEach(({ h, g, i }, k) => OPS.forEach((op, j) => {
    const want = valueOf(op, i, h + 1, g);
    if (want !== undefined && r.rows[k][j] !== want) wrong.push(`${op} ${i}, ${h + 1} bits, ${g}: ${r.rows[k][j]}, not ${want}`);
  }));
  assert.deepEqual(wrong.slice(0, 12), [], `${wrong.length} wrong`);
  assert.deepEqual((await diffCycles(files, 't', { cycles: inputs.length, inputs: k => ({ ...inputs[k], i: BigInt.asUintN(32, BigInt(inputs[k].i)) }) })).mismatches, []);
});

test('#11214 the C model: as the simulator', { skip: noCC }, () => {
  // (the slice's bound of two bits: the check gives a port of integer any value, outside the slice's too)
  const text = entity(OPS.map(op => TEXT[op].replace('#', 'i').replace('g(h', 'g(to_integer(h)')), '; i : in integer range -20 to 20', 'h : in unsigned(1 downto 0)');
  assert.deepEqual(checkCModel({ path: 't.vhd', lang: 'vhdl', top: 't', text }), { status: 'pass' });
});
