// An HDL source's Try it (#9243, core/hdl-try.js): the module it tries, the one the cursor is in, else the file's own name's,
// else its last; none (a package, errors) and a test bench refused with why. And that module's RTL schematic tried live, in
// VHDL and in Verilog, as the button does: drawn from the HDL, its inputs set, its outputs those of the module; no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleToTry } from '../core/hdl-try.js';
import { compile, elaborate } from '../core/compile.js';
import { modulesFromLibrary, schematicFromHdl } from '../core/schdoc.js';
import { buildLiveSim, fmtValue } from '../core/schlive.js';

const M = (name, file, line, role = 'design') => ({ name, file, line, role });

test('#9243 the module tried: at the cursor, the file\'s name\'s, its last', () => {
  const mods = [M('top', 'src/top.vhd', 40), M('helper', 'src/top.vhd', 5), M('a', 'src/two.v', 1), M('b', 'src/two.v', 9), M('x', 'src/x.v', 1)];
  assert.deepEqual(moduleToTry(mods, 'src/top.vhd', 41), { module: 'top' });
  assert.deepEqual(moduleToTry(mods, 'src/top.vhd', 39), { module: 'helper' });
  assert.deepEqual(moduleToTry(mods, 'src/top.vhd', 1), { module: 'top' });
  assert.deepEqual(moduleToTry(mods, 'src/top.vhd'), { module: 'top' });
  assert.deepEqual(moduleToTry(mods, 'src/two.v'), { module: 'b' });
  assert.deepEqual(moduleToTry(mods, 'src/two.v', 8), { module: 'a' });
});

test('#9243 no module, a test bench: refused, why', () => {
  assert.deepEqual(moduleToTry([M('a', 'src/a.v', 1)], 'src/pkg.vhd', 3), { reason: 'pkg.vhd has no module to try: a package, or a file with errors (Check Syntax says them)' });
  assert.deepEqual(moduleToTry([M('tb', 'src/tb.v', 1, 'sim')], 'src/tb.v', 1), { reason: 'tb is a test bench: it is run by Simulate' });
});

const SRC = {
  vhdl: ['add2.vhd', `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity add2 is
  port (a, b : in std_logic_vector(1 downto 0); s : out std_logic_vector(2 downto 0));
end add2;
architecture rtl of add2 is
begin
  s <= std_logic_vector(resize(unsigned(a), 3) + resize(unsigned(b), 3));
end rtl;
`],
  verilog: ['add2.v', 'module add2(input [1:0] a, input [1:0] b, output [2:0] s);\n  assign s = a + b;\nendmodule\n'],
};
for (const [lang, [path, text]] of Object.entries(SRC)) {
  test(`#9243 the RTL schematic of a ${lang} module tried: every input, its outputs, no warnings`, async () => {
    const sources = [{ path, text, lang }], lib = compile(sources), design = elaborate(lib, 'add2');
    assert.deepEqual([...lib.errors, ...design.diags], []);
    const modules = modulesFromLibrary(lib, { sources: { [path]: text }, asWritten: true });
    const doc = await schematicFromHdl(design.top, { sources: { [path]: text }, modules, lang });
    const r = buildLiveSim(doc, { modules, sources, lang });
    assert.deepEqual([r.ok, r.errors, r.warnings], [true, [], []]);
    const id = (n) => doc.ports.find((p) => p.name === n).id;
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      r.live.set(id('a'), BigInt(a)); r.live.set(id('b'), BigInt(b));
      assert.equal(fmtValue(r.live.portValue(id('s')), 'dec'), String(a + b), `${a} + ${b}`);
    }
  });
}
