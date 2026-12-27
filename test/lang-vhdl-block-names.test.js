// What a VHDL block statement declares is its own (#11325, IEEE 1076-1993, 9.1, 10.1 and 10.3): it hides the architecture's name of the same
// spelling in the block alone, and no other block sees it; in the hierarchy it is the block's, b1.s. The values are GHDL 6.1.0's;
// synthesized, the netlist against the simulation. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';
import { diffSynth } from './diff-synth.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';
import { signalDrivers } from '../core/hdl-drivers.js';
import { liftBlocks } from '../core/util.js';
import { toVerilog } from '../core/synth-verilog.js';
import { verifyEquivalence } from '../core/verify.js';
import { netlistOf } from '../core/compiled-sim.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const B=(decl,body)=>`library ieee; use ieee.std_logic_1164.all;\nentity sub is port (i : in std_logic; o : out std_logic); end; architecture r of sub is begin o <= not i; end;\nlibrary ieee; use ieee.std_logic_1164.all;\nentity tb is end; architecture a of tb is signal a : std_logic := '1'; signal b : std_logic := '0'; signal y, z, w : std_logic; ${decl}\nbegin\n${body}\nprocess begin wait for 5 ns; report std_logic'image(y) & std_logic'image(z) & std_logic'image(w); wait; end process; end;\n`;
const ROWS = [
  ['an alias in two blocks', B('',"b1: block alias al : std_logic is a; begin y <= al; end block;\nb2: block alias al : std_logic is b; begin z <= al; end block; w <= '1';"), "'1''0''1'"],
  ["an alias of the architecture and a block's", B('alias al : std_logic is a;',"w <= al;\nb1: block alias al : std_logic is b; begin y <= al; end block; z <= '1';"), "'0''1''1'"],
  ['a signal in two blocks', B('',"b1: block signal s : std_logic; begin s <= a; y <= s; end block;\nb2: block signal s : std_logic; begin s <= b; z <= s; end block; w <= '1';"), "'1''0''1'"],
  ["a signal of the architecture and a block's", B('signal s : std_logic;',"s <= '0'; w <= s;\nb1: block signal s : std_logic; begin s <= a; y <= s; end block; z <= s;"), "'1''0''0'"],
  ['a constant in two blocks', B('',"b1: block constant k : integer := 1; begin y <= '1' when k = 1 else '0'; end block;\nb2: block constant k : integer := 2; begin z <= '1' when k = 1 else '0'; end block; w <= '1';"), "'1''0''1'"],
  ['an alias in two blocks, written through', B('signal p, q : std_logic;',"b1: block alias al : std_logic is p; begin al <= '1'; end block;\nb2: block alias al : std_logic is q; begin al <= '0'; end block; y <= p; z <= q; w <= '1';"), "'1''0''1'"],
  ['a block in a block', B('signal s : std_logic;',"s <= '0';\nb1: block signal s : std_logic; begin s <= '1'; bi: block signal s : std_logic; begin s <= 'Z'; y <= s; end block; z <= s; end block; w <= s;"), "'Z''1''0'"],
  ['a block in a for generate', B('type v_t is array (0 to 1) of std_logic; signal v : v_t;',"g: for i in 0 to 1 generate bk: block signal s : std_logic; begin s <= '1' when i = 1 else '0'; v(i) <= s; end block; end generate; y <= v(0); z <= v(1); w <= '1';"), "'0''1''1'"],
  ['a for generate in a block', B('type v_t is array (0 to 1) of std_logic;',"bk: block signal v : v_t; begin g: for i in 0 to 1 generate v(i) <= '1' when i = 1 else '0'; end generate; y <= v(0); z <= v(1); end block; w <= '1';"), "'0''1''1'"],
  ['a component and an instance in two blocks', B('',"b1: block component sub is port (i : in std_logic; o : out std_logic); end component; begin u: sub port map (a, y); end block;\nb2: block component sub is port (i : in std_logic; o : out std_logic); end component; begin u: sub port map (b, z); end block; w <= '1';"), "'0''1''1'"],
  ['a function in two blocks', B('',"b1: block function f(x : std_logic) return std_logic is begin return x; end; begin y <= f(a); end block;\nb2: block function f(x : std_logic) return std_logic is begin return not x; end; begin z <= f(a); end block; w <= '1';"), "'1''0''1'"],
  ['an enumeration in two blocks', B('',"b1: block type t is (p, q); signal s : t := q; begin y <= '1' when s = q else '0'; end block;\nb2: block type t is (q, p); signal s : t; begin z <= '1' when s = q else '0'; end block; w <= '1';"), "'1''1''1'"],
  ["the architecture's names, read in a block", B('signal s : std_logic := \'1\';',"b1: block begin y <= s; z <= not s; end block; w <= '1';"), "'1''0''1'"],
  ['processes in two blocks', B('',"b1: block signal s : std_logic := '0'; begin process begin s <= '1'; wait for 1 ns; y <= s; wait; end process; end block;\nb2: block signal s : std_logic := '0'; begin process (s) begin z <= s; end process; end block; w <= '1';"), "'1''0''1'"],
];
test('#11325 a block\'s aliases, signals, constants, types, functions and components are its own; no warning', () => {
  for (const [name, text, want] of ROWS) assert.deepEqual(outW(text), [want], name);
});

test('#11325 a block\'s name outside it is not declared', () => {
  assert.deepEqual(diags(B('', "b1: block signal s : std_logic; begin s <= a; end block; y <= s; z <= '1'; w <= '1';")).map((x) => `${x.severity} ${x.line}: ${x.message}`), ["error 6: 's' is not declared"]);
});

const entity = (body) => `library ieee; use ieee.std_logic_1164.all;
entity t is port (clk : in std_logic; d : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture a of t is signal s : std_logic;
begin
s <= '0';
${body}
end;
`;
const NEST = "b1: block signal s : std_logic; begin s <= d(0); g: for i in 0 to 1 generate bi: block signal s : std_logic; begin\ns <= d(i+1); q(i) <= s; end block; end generate; q(2) <= s; end block; q(3) <= d(3);";
test('#11325 synthesized: each block its own', { timeout: 600000 }, async () => {
  for (const [name, body] of [
    ['aliases', 'b1: block alias al : std_logic is d(0); begin q(0) <= al; end block;\nb2: block alias al : std_logic is d(1); begin q(1) <= al; end block; q(3 downto 2) <= d(3 downto 2);'],
    ['registers', 'b1: block signal s : std_logic; begin process (clk) begin if rising_edge(clk) then s <= d(0); end if; end process; q(0) <= s; end block;\nb2: block signal s : std_logic_vector(1 downto 0); constant k : integer := 2; begin process (clk) begin if rising_edge(clk) then s <= d(k downto 1); end if; end process; q(2 downto 1) <= s; end block; q(3) <= d(3);'],
    ['nested', NEST],
  ]) {
    const r = await diffSynth({ name, sources: [{ path: 't.vhd', lang: 'vhdl', text: entity(body) }], top: 't', sim: { cycles: 80 } });
    assert.deepEqual([r.status, r.mismatch ?? null, r.warnings, !!r.idle], ['pass', null, [], false], `${name}: ${r.reason ?? ''}`);
  }
});

test('#11325 the names of the hierarchy, and the lines that drive them', () => {
  const lib = compile([{ path: 't.vhd', text: entity(NEST) }]), names = elaborate(lib, 't').signals.map((s) => s.name);
  assert.deepEqual(names.filter((n) => /\bs$/.test(n)), ['s', 'b1.s', 'b1.g[0].bi.s', 'b1.g[1].bi.s']);
  const where = signalDrivers(lib, 't');
  assert.deepEqual(['s', 'b1.s', 'b2.s'].map((n) => where(n).map((x) => x.line)), [[5], [6], []]);
});

// [what, the declarations, the statements, what the Verilog has]; d the input, q the output, both (3 downto 0)
const s = (label, value, at) => `${label}: block signal s : std_logic; begin s <= ${value}; q(${at}) <= s; end block;`;
const ST = (label, values, at) => `${label}: block type st is (${values}); signal z : st := idle; begin process (clk) begin if rising_edge(clk) then if z = idle then z <= run; else z <= idle; end if; end if; end process; q(${at}) <= '1' when z = run else '0'; end block;`;
const F = (label, value, at) => `${label}: block function f(x : std_logic) return std_logic is begin return ${value}; end; begin q(${at}) <= f(d(${at})); end block;`;
const TRANSLATED = [
  ['a name in the block alone keeps it', '', "b1: block signal n : std_logic; begin n <= d(0); q(0) <= n; end block; q(3 downto 1) <= d(3 downto 1);", /wire n;[^]*assign n = d\[0\];[^]*assign q\[0\] = n;/],
  ["the architecture's name and two blocks'", 'signal s : std_logic;', `s <= d(3); q(3) <= s; ${s('b1', 'd(0)', 0)} ${s('b2', 'not d(1)', 1)} q(2) <= '0';`, /wire s;[^]*wire b1_s;[^]*wire b2_s;/],
  ['a new name that is taken', 'signal s, b1_s : std_logic;', `s <= d(3); q(3) <= s; b1_s <= d(2); q(2) <= b1_s; ${s('b1', 'd(0)', 0)} q(1) <= '1';`, /wire b1_s_2;/],
  ['a block in a block', '', "b1: block signal s : std_logic; begin s <= d(0); b2: block signal s : std_logic; begin s <= d(1); q(1) <= s; end block; q(0) <= s; end block; q(3 downto 2) <= \"00\";", /assign q\[1\] = b2_s;[^]*assign q\[0\] = b1_s;/],
  ["a process's variable of the name, inside", 'signal s : std_logic;', "s <= d(3); q(3) <= s; b1: block signal s : std_logic_vector(1 downto 0); begin s <= d(1 downto 0); process (d) variable s : std_logic; begin s := d(2); q(2) <= s; end process; q(1 downto 0) <= s; end block;", /assign q\[1:0\] = b1_s;/],
  ['a function', '', `${F('b1', 'x', 0)} ${F('b2', 'not x', 1)} q(3 downto 2) <= "00";`, /q\[0\] = b1_f\(d\[0\]\);[^]*q\[1\] = b2_f\(d\[1\]\);/],
  ['a constant', 'constant k : integer := 0;', 'b1: block constant k : integer := 1; begin q(1) <= d(k); end block; q(0) <= d(k); q(3 downto 2) <= "00";', /b1_k/],
  ["an enumeration's values", '', `${ST('b1', 'idle, run', 0)} ${ST('b2', 'run, idle', 1)} q(3 downto 2) <= "00";`, /b1_idle = 1'd0, b1_run = 1'd1;[^]*b2_run = 1'd0, b2_idle = 1'd1;/],
  ["a generate's label", '', ['b1', 'b2'].map((b, k) => `${b}: block signal s : std_logic_vector(1 downto 0); begin g: for i in 0 to 1 generate s(i) <= d(i + ${2 * k}); end generate; q(${2 * k + 1} downto ${2 * k}) <= s; end block;`).join('\n'), /begin : b1_g[^]*begin : b2_g/],
];
test('#11325 translated to Verilog: a block\'s names among the module\'s, one that is another\'s too with the block\'s label before it; it does as the VHDL', () => {
  const bench = { path: 'tb.v', text: 'module tb; reg clk = 0; reg [3:0] d = 0; wire [3:0] q; t u(.clk(clk), .d(d), .q(q)); integer i;\ninitial for (i = 0; i < 16; i = i + 1) begin d = i; #1 clk = 1; #1 clk = 0; $display("%b", q); end\nendmodule' };
  const run = (path, text) => {
    const r = simulate([{ path, text }, bench], 'tb', { until: 1e9 });
    assert.deepEqual([...r.errors, ...r.design.diags].map((x) => `${x.line} ${x.message}`), []);
    return r.sim.log.filter((l) => l.kind !== 'note').map((l) => l.text);
  };
  for (const [name, decls, body, has] of TRANSLATED) {
    const text = `library ieee; use ieee.std_logic_1164.all;\nentity t is port (clk : in std_logic; d : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;\narchitecture a of t is ${decls}\nbegin\n${body}\nend;\n`;
    const r = translateSource(text, { path: 't.vhd', to: 'verilog' });
    assert.deepEqual([r.ok, r.errors ?? []], [true, []], name);
    assert.match(r.text, has, name);
    const lines = run('t.vhd', text);
    assert.equal(lines.length, 16, name);
    assert.deepEqual(run('v.v', r.text), lines, name);
  }
});

test('#11325 translated to Verilog: a name that may be a record\'s field, refused with its line; a component that two blocks declare, built', () => {
  const part = (b, k) => `${b}: block component c port (i : in std_logic; o : out std_logic); end component; begin u: c port map (i => d(${k}), o => q(${k})); end block;`;
  const field = "b1: block type r_t is record s : std_logic; end record; signal s : r_t; begin s <= (s => d(0)); q(0) <= s.s; end block;";
  const r = translateSource(entity(field), { path: 't.vhd', to: 'verilog' });
  assert.deepEqual([r.ok, r.errors], [false, [{ line: 6, message: "the block 'b1' (a name that it declares is another's too) cannot be translated to Verilog" }]]);
  const same = translateSource(entity(`${part('b1', 0)} ${part('b2', 1)}`), { path: 't.vhd', to: 'verilog' });
  assert.deepEqual([same.ok, same.errors ?? []], [true, []]);
  assert.match(same.text, /c b1_u \([^]*c b2_u \(/);
});

test('#11325 liftBlocks: a module with no block as it is; the blocks\' declarations and statements the module\'s', () => {
  const unit = (body) => compile([{ path: 't.vhd', text: entity(body) }]).modules.get('t');
  const none = unit("q <= d;"), one = unit("b1: block signal n : std_logic; begin n <= d(0); q(0) <= n; end block;"), shared = unit("b1: block signal s : std_logic; begin q(0) <= s; end block;");
  assert.equal(liftBlocks(none), none);
  assert.deepEqual([liftBlocks(one).decls.map((d) => d.name), liftBlocks(one).items.map((x) => x.kind)], [['s', 'n'], ['assign', 'assign', 'assign']]);
  assert.deepEqual([one.items.length, liftBlocks(shared).items.map((x) => x.kind)], [2, ['assign', 'generate_if']]);
});

// what reads the synthesis's Verilog with the labels' attribute in it (#11603): Verify and the compiled simulator's netlist; and the text of a design with none
test('#11603 the paths of the blocks and the if-generates in the synthesis\'s Verilog: read by Verify and the compiled simulator, none without a label', async () => {
  const H = 'library ieee; use ieee.std_logic_1164.all;\n', P = 'port (clk, d : in std_logic; q : out std_logic); end;\n', reg = (s, d) => `process (clk) begin if rising_edge(clk) then ${s} <= ${d}; end if; end process;`;
  const blk = `${H}entity blk is ${P}architecture a of blk is signal m, n : std_logic := '0'; begin
  b1 : block signal s : std_logic := '0'; begin ${reg('s', 'd')} m <= s; end block;
  b2 : block signal s : std_logic := '0'; begin ${reg('s', 'm')} n <= s; end block;
  g : if true generate signal s : std_logic := '0'; begin ${reg('s', 'n')} q <= s; end generate; end;\n`;
  const plain = `${H}entity plain is ${P}architecture a of plain is signal x, y, z : std_logic := '0'; begin ${reg('x', 'd')} ${reg('y', 'x')} ${reg('z', 'y')} q <= z; end;\n`;
  const sources = [{ path: 'blk.vhd', lang: 'vhdl', text: blk }, { path: 'plain.vhd', lang: 'vhdl', text: plain }], of = top => elaborate(compile(sources), top);
  assert.match(toVerilog(of('blk')).text, /^\(\* scope_labels = "b1 b2 g" \*\)\nmodule blk /m);
  assert.doesNotMatch(toVerilog(of('plain')).text, /scope_labels/);
  const { status, warnings, errors } = await verifyEquivalence(sources, { top: 'blk', reference: 'plain', run: yosysNode });
  assert.deepEqual([status, warnings, errors], ['proved', [], []]);
  const { json, warnings: said } = await netlistOf(of('blk'), { run: yosysNode });
  assert.deepEqual([Object.keys(json.modules.blk.cells).length, said], [3, []]);
});
