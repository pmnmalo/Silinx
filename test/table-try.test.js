// A truth table's and a Boolean algebra's Try it (#9243, core/table-try.js): each step the row its inputs give, the first
// the most significant bit, its outputs as the table's generated HDL simulated (VHDL and Verilog, no warnings) and as its
// virtual chip, a don't care named with the value its form gives it; an input not given 0; a table with errors says them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareTableTry, tableTryStep } from '../core/table-try.js';
import { tableChipModel } from '../core/circuit-live-model.js';
import { generateTableHdl, madeColumns, newTable, normalizeTable, truthTableFromModule, FORMS } from '../core/logic.js';

const table = (form) => normalizeTable({ ...newTable('t', ['a', 'b', 'c'], ['f', 'g']), form, table: { f: '01X1X011', g: '00010111' } });
const valuesOf = (m, r) => Object.fromEntries(m.inputs.map((n, j) => [n, (r >> (m.inputs.length - 1 - j)) & 1]));

test('#9243 every row, in every form: as the generated HDL in both languages and as the virtual chip; the don\'t cares named', () => {
  for (const form of FORMS) {
    const m = table(form), p = prepareTableTry(m), chip = tableChipModel(m);
    assert.equal(p.errors, undefined);
    for (const [lang, ext] of [['vhdl', 'vhd'], ['verilog', 'v']]) {
      const ref = truthTableFromModule([{ path: `t.${ext}`, text: generateTableHdl(m, lang).code }], 't');
      assert.deepEqual(ref.warnings, [], `${form} ${lang}: no warnings`);
      for (let r = 0; r < 8; r++) {
        const s = tableTryStep(p.sim, valuesOf(m, r));
        assert.deepEqual(s, { row: r, outputs: { f: Number(ref.table.f[r]), g: Number(ref.table.g[r]) }, dontCares: r === 2 || r === 4 ? ['f'] : [] }, `${form} ${lang} row ${r}`);
        const lv = chip.run(Object.fromEntries(Object.entries(valuesOf(m, r)).map(([n, v]) => [n, String(v)])));
        assert.deepEqual(lv, { f: String(s.outputs.f), g: String(s.outputs.g) }, `${form} row ${r}: the chip's`);
      }
    }
  }
});

test('#9243 inputs not given are 0; 16 inputs; a column with no don\'t care is the table\'s', () => {
  const { sim } = prepareTableTry(table('sop'));
  assert.deepEqual(tableTryStep(sim), { row: 0, outputs: { f: 0, g: 0 }, dontCares: [] });
  assert.deepEqual(tableTryStep(sim, { b: 1, c: 1 }).row, 3);
  assert.equal(madeColumns(sim.m).g, sim.m.table.g);
  const ins = Array.from({ length: 16 }, (_, i) => `i${i}`);
  const big = prepareTableTry({ ...newTable('big', ins, ['y']), table: { y: '1'.padStart(2 ** 16, '0') } });
  assert.deepEqual(tableTryStep(big.sim, Object.fromEntries(ins.map((n) => [n, 1]))), { row: 65535, outputs: { y: 1 }, dontCares: [] });
  assert.equal(tableTryStep(big.sim, { i0: 1 }).row, 32768);
});

test('#9243 a table with errors cannot be tried: every error said; a warning does not stop it', () => {
  assert.deepEqual(prepareTableTry(newTable('t', ['a', 'a'], ['f'])), { errors: ["the name 'a' is used twice"] });
  assert.deepEqual(prepareTableTry({ name: 't', inputs: [], outputs: [] }).errors, ['a truth table has 1 to 16 inputs', 'a truth table has at least 1 output']);
  assert.equal(prepareTableTry(newTable('t', ['a', 'cover'], ['f'])).errors, undefined);
});
