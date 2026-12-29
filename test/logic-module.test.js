// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A truth table's module: its name, an error where the generated HDL would not compile (#10819), and the table of a module
// of up to the 16 input bits its dialog says (#10817: over 12, more combinations than one test bench holds), against the
// function computed here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_INPUTS, generateTableHdl, newTable, truthTableFromModule, validateTable } from '../core/logic.js';
import { compile, elaborate } from '../core/compile.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t } = await import('../web/js/i18n.js');

const said = (doc) => validateTable(doc).map((d) => `${d.severity}: ${d.message}`);
const named = (name, lang) => ({ ...newTable(name, ['a', 'b'], ['f']), lang, table: { f: '0110' } });

test('#10819 a table named foo__bar or foo_: an error in VHDL, no HDL made; in Verilog a name as any other, its module compiled and simulated', () => {
  for (const name of ['foo__bar', 'foo_', 'a__']) {
    const why = `'${name}' is not a valid VHDL module name (a letter, then letters, digits and single _, not at the end)`;
    assert.deepEqual(said(named(name, 'vhdl')), [`error: ${why}`]);
    assert.throws(() => generateTableHdl(named(name, 'vhdl')), { message: why });
    assert.throws(() => generateTableHdl(named(name, 'verilog'), 'vhdl'), { message: why }, 'the language asked for, not the table\'s');
    assert.equal(t(why), `'${name}' não é um nome de módulo VHDL válido (uma letra, depois letras, algarismos e _ simples, não no fim)`);
    assert.deepEqual(said(named(name, 'verilog')), []);
    const g = generateTableHdl(named(name, 'verilog')), src = [{ path: g.filename, text: g.code }], lib = compile(src);
    assert.deepEqual([...lib.errors, ...elaborate(lib, name).diags], []);
    assert.deepEqual(truthTableFromModule(src, name).table, { f: '0110' });
  }
  for (const lang of ['vhdl', 'verilog']) {
    assert.deepEqual(said(named('foo_bar', lang)), []);
    assert.deepEqual(said(named('_foo', lang)), ["error: '_foo' is not a valid module name"]);
  }
});

const wide = (n, lang) => (lang === 'verilog'
  ? { path: 'p.v', text: `module p(input [${n - 2}:0] a, input b, output [1:0] y);\n  assign y = {^a ^ b, a > 1000};\nendmodule\n` }
  : { path: 'p.vhd', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity p is port (a : in std_logic_vector(${n - 2} downto 0); b : in std_logic; y : out std_logic_vector(1 downto 0)); end p;
architecture rtl of p is begin
  process (a, b) variable x : std_logic; begin
    x := b; for i in a'range loop x := x xor a(i); end loop; y(1) <= x;
  end process;
  y(0) <= '1' when unsigned(a) > 1000 else '0';
end rtl;
` });

test('#10817 the table of a module of 12, 13 and 16 input bits, every row, in VHDL and in Verilog; 17 refused', () => {
  for (const [n, langs] of [[12, ['vhdl', 'verilog']], [13, ['vhdl', 'verilog']], [MAX_INPUTS, ['vhdl', 'verilog']]]) {
    const row = [...Array(2 ** n).keys()], ones = (r) => r.toString(2).replaceAll('0', '').length;
    for (const lang of langs) {
      const x = truthTableFromModule([wide(n, lang)], 'p');
      assert.deepEqual([x.inputs.length, x.inputs[0], x.inputs.at(-1), x.outputs, x.warnings], [n, `a_${n - 2}`, 'b', ['y_1', 'y_0'], []], `${n} ${lang}`);
      assert.ok(x.table.y_1 === row.map((r) => ones(r) % 2).join(''), `${n} ${lang}: y_1`);
      assert.ok(x.table.y_0 === row.map((r) => ((r >> 1) > 1000 ? 1 : 0)).join(''), `${n} ${lang}: y_0`);
    }
  }
  assert.throws(() => truthTableFromModule([wide(17, 'verilog')], 'p'), { message: "'p' has 17 input bits: a truth table takes at most 16" });
});
