// The names of an instance in a translated VHDL file (#11676, core/translate-names.js): as the unit it is of has them, whatever the file's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translateSource } from '../core/translate.js';
import { primitiveSources } from '../core/unisim.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const LIB = 'library ieee; use ieee.std_logic_1164.all;\n', UNISIM = `${LIB}library unisim; use unisim.vcomponents.all;\n`;
const file = (path, text) => ({ path, text, lang: path.endsWith('.v') ? 'verilog' : 'vhdl' });
function verilogOf(path, sources) {
  const r = translateSource(sources.find(s => s.path === path).text, { path, to: 'verilog', sources });
  assert.deepEqual([r.ok, r.errors], [true, []]);
  return r.text;
}
// what q is as d and the clock are driven, with no message of the elaboration or of the simulation
function run(sources) {
  const all = [...primitiveSources(sources), ...sources], lib = compile(all);
  assert.deepEqual(lib.errors.map(e => e.message), []);
  const design = elaborate(lib, 't');
  assert.deepEqual(design.diags.map(d => d.message), []);
  const sim = new Simulator(design, {}), port = Object.fromEntries(design.top.ports.map(p => [p.name.toLowerCase(), p.sig])), seen = [];
  let at = 0;
  const go = values => { for (const [n, v] of Object.entries(values)) sim.force(port[n], V.fromInt(BigInt(v), 1, false)); sim.run(at += 200000); };
  for (const d of [1, 0, 1, 1, 0]) { go({ d, clk: 0 }); go({ clk: 1 }); seen.push(V.toBin(port.q.val)); }
  return { seen, log: sim.log.map(l => l.text) };
}

test('#11676 a primitive has its library\'s names, its ports and its generics too, whatever the design\'s are', () => {
  const vhdl = file('t.vhd', `${UNISIM}entity t is port (clk, d, init : in std_logic; q, o : out std_logic); end;
architecture a of t is signal i : std_logic; begin
  r : fdce generic map (init => '0') port map (c => clk, ce => '1', clr => '0', d => d, q => i);
  b : BUFG port map (i => i, o => q);
  o <= init;
end;`);
  const text = verilogOf('t.vhd', [vhdl]);
  assert.match(text, /FDCE #\(\.INIT\(1'b0\)\) r \(\n\s+\.C\(clk\),\n\s+\.CE\(1'b1\),\n\s+\.CLR\(1'b0\),\n\s+\.D\(d\),\n\s+\.Q\(i\)\n/);
  assert.match(text, /BUFG b \(\n\s+\.I\(i\),\n\s+\.O\(q\)\n/);
  const asVhdl = run([vhdl]);
  assert.deepEqual(asVhdl, { seen: ['1', '0', '1', '1', '0'], log: [] });
  assert.deepEqual(run([file('t.v', text)]), asVhdl);
});
test('#11676 one that has no model here is in capitals, as Xilinx\'s are', () => {
  const text = verilogOf('t.vhd', [file('t.vhd', `${UNISIM}entity t is port (clk : in std_logic; q : out std_logic); end;
architecture a of t is begin u : some_new_primitive generic map (mode => 3) port map (clk => clk, q => q); end;`)]);
  assert.match(text, /SOME_NEW_PRIMITIVE #\(\.MODE\(3\)\) u \(\n\s+\.CLK\(clk\),\n\s+\.Q\(q\)\n/);
});
test('#11676 an entity of another file: as its own translation has them, a reserved word renamed', () => {
  const sources = [file('t.vhd', `${LIB}entity t is port (clk, d : in std_logic; q : out std_logic); end;
architecture a of t is begin u : entity work.sub generic map (n => 3) port map (clk => clk, reg => d, q => q); end;`),
  file('sub.vhd', `${LIB}entity Sub is generic (N : integer := 1); port (CLK, Reg : in std_logic; Q : out std_logic); end;
architecture a of Sub is begin process (CLK) begin if rising_edge(CLK) then Q <= Reg; end if; end process; end;`)];
  const top = verilogOf('t.vhd', sources), sub = verilogOf('sub.vhd', sources);
  const name = /input wire (Reg_?),/i.exec(sub)[1];
  assert.match(sub, /module Sub #\(\n\s+parameter N = 1\n/);
  assert.match(top, new RegExp(`Sub #\\(\\.N\\(3\\)\\) u \\(\\n\\s+\\.CLK\\(clk\\),\\n\\s+\\.${name}\\(d\\),\\n\\s+\\.Q\\(q\\)\\n`));
  assert.deepEqual(run([file('t.v', top), file('sub.v', sub)]), run(sources));
  // (named as a primitive is, it is the project's)
  const own = [file('t.vhd', `${UNISIM}entity t is port (d : in std_logic; q : out std_logic); end; architecture a of t is begin u : entity work.bufg port map (i => d, o => q); end;`),
    file('b.vhd', `${LIB}entity bufg is port (i : in std_logic; o : out std_logic); end; architecture a of bufg is begin o <= i; end;`)];
  assert.match(verilogOf('t.vhd', own), /bufg u \(\n\s+\.i\(d\),\n\s+\.o\(q\)\n/);
});
test('#11676 a module of a Verilog source, and a component of a netlist: as they declare them', () => {
  const top = `${LIB}entity t is port (clk, d : in std_logic; q : out std_logic); end; architecture a of t is
component my_core is generic (width : integer := 1); port (Clk, D_in : in std_logic; Q : out std_logic); end component;
begin u : my_core generic map (width => 2) port map (clk => clk, d_in => d, q => q); end;`;
  assert.match(verilogOf('t.vhd', [file('t.vhd', top)]), /my_core #\(\.width\(2\)\) u \(\n\s+\.Clk\(clk\),\n\s+\.D_in\(d\),\n\s+\.Q\(q\)\n/);
  const v = file('c.v', 'module My_Core #(parameter Width = 1) (input clk, input D_IN, output reg q); always @(posedge clk) q <= D_IN; endmodule');
  assert.match(verilogOf('t.vhd', [file('t.vhd', top), v]), /My_Core #\(\.Width\(2\)\) u \(\n\s+\.clk\(clk\),\n\s+\.D_IN\(d\),\n\s+\.q\(q\)\n/);
});
test('#11676 the names of a unit are looked for once, however many its instances', () => {
  const reads = n => {
    let count = 0;
    const sub = { path: 'sub.vhd', lang: 'vhdl', get text() { count++; return `${LIB}entity Sub is port (A : in std_logic; Y : out std_logic); end; architecture r of Sub is begin Y <= A; end;`; } };
    const top = file('t.vhd', `${LIB}entity t is port (d : in std_logic; q : out std_logic_vector(${n - 1} downto 0)); end; architecture r of t is begin
${Array.from({ length: n }, (_, i) => `u${i} : entity work.sub port map (a => d, y => q(${i}));`).join('\n')} end;`);
    assert.equal(verilogOf('t.vhd', [top, sub]).match(/^ *Sub u\d+ \(\n\s+\.A\(d\),$/gm).length, n);
    return count;
  };
  assert.equal(reads(40), reads(2));
});
