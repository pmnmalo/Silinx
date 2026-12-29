// #10888: the VHDL simulation models of the Silinx toolchain (core/sim-model.js) declare a vector of one element of the top as
// a vector, not as a bit, so that the test bench's port map is right on the model as on the design: the entity's ports in the
// Post-Synthesis, Post-Translate and Post-Map models, the design checks of the test bench on each with no error, and each
// model, in VHDL and in Verilog, simulated as the design is. #11628: each vector of the range that the design declares, so that a port map
// bit by bit is right too.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { scalarizeNetlist } from '../core/netlist-hier.js';
import { postMapModels, postSynthesisModels, postTranslateModels } from '../core/sim-model.js';
import { Simulator } from '../core/simulator.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { portRange } from '../core/techview.js';
import { primitiveSources } from '../core/unisim.js';
import { pack } from '../packages/silinx-fpga/src/fpga/pack.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const vhdl = (path, text) => ({ path, lang: 'vhdl', text });
const DUT = vhdl('m.vhd', `library IEEE; use IEEE.STD_LOGIC_1164.ALL;
entity m is port ( a : in std_logic_vector(0 downto 0); u : in std_logic_vector(0 to 3); h : in std_logic_vector(5 downto 5); s : in std_logic;
  ya : out std_logic_vector(0 downto 0); yu : out std_logic_vector(0 to 3); yb : out std_logic_vector(0 downto 0); ys : out std_logic; io : inout std_logic_vector(0 downto 0) ); end;
architecture r of m is begin
  ya <= a; yb(0) <= a(0) xor h(5); yu <= u(0) & (u(1) and s) & u(2) & (u(3) or s); ys <= not s; io(0) <= s when a(0) = '1' else 'Z';
end;`);
const TB = vhdl('tb.vhd', `library IEEE; use IEEE.STD_LOGIC_1164.ALL;
entity tb is end;
architecture t of tb is
  signal a, h, ya, yb, io : std_logic_vector(0 downto 0) := "1"; signal u, yu : std_logic_vector(0 to 3) := "1000"; signal s, ys : std_logic := '0';
begin
  d: entity work.m port map (a => a, u => u, h => h, s => s, ya => ya, yu => yu, yb => yb, ys => ys, io => io);
  process begin
    io <= "Z"; wait for 50 ns;
    assert ya = "1" and yu = "1000" and yb = "0" and ys = '1' and io = "0" report "first" severity error;
    s <= '1'; u <= "0100"; h <= "0"; wait for 50 ns;
    assert ya = "1" and yu = "0101" and yb = "1" and ys = '0' and io = "1" report "second" severity error;
    report "end"; wait;
  end process;
end;`);
// the ports associated bit by bit, by the design's own indexes
const TB_BITS = vhdl('tb.vhd', TB.text.replace('u => u, h => h,', 'u(0) => u(0), u(1) => u(1), u(2) => u(2), u(3) => u(3), h(5) => h(0),').replace('yu => yu,', 'yu(0) => yu(0), yu(1) => yu(1), yu(2) => yu(2), yu(3) => yu(3),'));
const PORTS = ['a : in STD_LOGIC_VECTOR ( 0 downto 0 )', 'u : in STD_LOGIC_VECTOR ( 0 to 3 )', 'h : in STD_LOGIC_VECTOR ( 5 downto 5 )', 's : in STD_LOGIC',
  'ya : out STD_LOGIC_VECTOR ( 0 downto 0 )', 'yu : out STD_LOGIC_VECTOR ( 0 to 3 )', 'yb : out STD_LOGIC_VECTOR ( 0 downto 0 )', 'ys : out STD_LOGIC', 'io : inout STD_LOGIC_VECTOR ( 0 downto 0 )'];

function bench(file, tb = TB) {
  const sources = [...primitiveSources([tb, file]), tb, file], lib = compile(sources), design = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...design.diags], [], file.path);
  const s = new Simulator(design);
  s.run(2e5);
  return { said: s.log.map(e => e.text), errors: designChecks(lib, design, { sources }).filter(d => d.severity === 'error' && !d.file.startsWith('<')).map(d => `${d.file}:${d.line} ${d.message}`) };
}

let models;
before(async () => {
  const r = await synthesizeOpen(elaborate(compile([DUT]), 'm'), { family: 'spartan3e', run: yosysNode });
  const nl = () => readYosysJson(r.files['m.json']);
  models = { synthesis: postSynthesisModels(r, { top: 'm' }), translate: postTranslateModels(nl(), { top: 'm' }), map: postMapModels(nl(), pack(nl()), { top: 'm' }) };
});

test('#10888 the test bench on the design itself: no error, every value right', () => {
  for (const tb of [TB, TB_BITS]) assert.deepEqual(bench(DUT, tb), { said: ['end'], errors: [] });
});

for (const kind of ['synthesis', 'translate', 'map']) {
  test(`#10888 the ${kind} model: a vector of one element is a vector in its entity, and the test bench is right on it, in VHDL and in Verilog`, () => {
    const m = models[kind], entity = /^entity m is\s+port \(\n([\s\S]*?)\n {2}\);\nend m;$/m.exec(m.vhdl)[1];
    assert.deepEqual(entity.split(';\n').map(l => l.trim()), PORTS);
    for (const tb of [TB, TB_BITS]) assert.deepEqual(bench(vhdl('model.vhd', m.vhdl), tb), { said: ['end'], errors: [] });
    assert.deepEqual(bench(vhdl('model.vhd', scalarizeNetlist(m.vhdl))).said, ['end']);
    assert.deepEqual(bench({ path: 'model.v', lang: 'verilog', text: m.verilog }), { said: ['end'], errors: [] });
  });
}

test('#10888 portRange: a bit, a vector, one of one element marked by Yosys or with an index of its own', () => {
  const range = (names, more) => { const { bus, msb, lsb, bits } = portRange({ bits: names.map(name => ({ name, net: 2 })), ...more }); return [bus, msb, lsb, bits.map(b => b.index)]; };
  assert.deepEqual(range(['x']), [false, null, null, [null]]);
  assert.deepEqual(range(['x'], { oneBitBus: true }), [true, 0, 0, [0]]);
  assert.deepEqual(range(['x<3>']), [true, 3, 3, [3]]);
  assert.deepEqual(range(['x<4>', 'x<5>']), [true, 5, 4, [4, 5]]);
});
