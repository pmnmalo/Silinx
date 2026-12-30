// A combinational process's variable that keeps its value and is read after it is assigned (#10745, packages/silinx-hdl/src/
// synth-latch.js): what reads it takes the latch's output, not its data (Yosys's proc_dlatch); the compiled engine against the
// event simulator, and the exact latch warnings of Yosys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { toVerilog } from '../core/synth-verilog.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compiledOf, designOf } from './compiled-diff.js';

const vhdl = (decl, body) => [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (c : in std_logic_vector(7 downto 0); q, p : out std_logic_vector(3 downto 0)); end t;
architecture a of t is begin process (c) ${decl} begin ${body} end process; end a;
` }];
const verilog = (decl, body, head = 'always @*') => [{ path: 't.sv', lang: 'verilog', text: `module t(input [7:0] c, output reg [3:0] q, output reg [3:0] p);
  ${decl}
  ${head} begin ${body} end
endmodule
` }];
const R = 'variable r : std_logic_vector(3 downto 0);', EACH = [0, 1, 2, 3];

// [name, files, the names of its latches in Yosys's warnings]
const FORMS = [
  ['a VHDL variable', vhdl(R, "if c(0) = '1' then r := c(7 downto 4); end if; q <= r; p <= not r;"), ['p0_v0']],
  ['some of its bits always assigned', vhdl(R, "r(1 downto 0) := c(5 downto 4); if c(0) = '1' then r(3) := c(7); end if; if c(1) = '1' then r(2) := c(6); end if; q <= r; p <= r;"), ['p0_v0 [2]', 'p0_v0 [3]']],
  ['two variables, one of the other', vhdl('variable r, s : std_logic_vector(3 downto 0);', "if c(0) = '1' then r := c(7 downto 4); end if; if c(1) = '1' then s := not r; end if; q <= s; p <= r xor s;"), ['p0_v0', 'p0_v1']],
  ['a case, and a condition on it', vhdl(R, 'case c(1 downto 0) is when "00" => r := c(7 downto 4); when others => null; end case; q <= r; p <= "0000"; if r = "1010" then p <= "1111"; end if;'), ['p0_v0']],
  ['a loop, bit by bit', vhdl(R, "for i in 0 to 3 loop if c(i) = '1' then r(i) := c(i + 4); end if; end loop; q <= r; p <= r;"), EACH.map((i) => `p0_v0 [${i}]`)],
  ['a variable of its own beside it', vhdl('variable r, t : std_logic_vector(3 downto 0);', "t := c(7 downto 4) xor \"0101\"; if c(0) = '1' then r := t; end if; t := r; q <= t; p <= t;"), ['p0_v0']],
  ['an integer', vhdl('variable r : integer range 0 to 15;', "if c(0) = '1' then r := to_integer(unsigned(c(7 downto 4))); end if; q <= std_logic_vector(to_unsigned(r, 4)); p <= \"0000\";"), ['p0_v0']],
  ['an array, word by word', vhdl('type m is array (0 to 1) of std_logic_vector(3 downto 0); variable r : m;', "if c(0) = '1' then r(0) := c(7 downto 4); end if; if c(1) = '1' then r(1) := c(7 downto 4); end if; q <= r(0); p <= r(1);"), ['p0_v0[0]', 'p0_v0[1]']],
  ['a procedure of the process', vhdl(`${R} procedure w is begin if c(0) = '1' then r := c(7 downto 4); end if; end w;`, 'w; q <= r; p <= r;'), ['p0_v0']],
  ["Verilog's =", verilog('reg [3:0] r;', 'if (c[0]) r = c[7:4]; q = r; p = ~r;'), ['r']],
  ["Verilog's = and <=", verilog('reg [3:0] r;', 'if (c[0]) r = c[7:4]; q <= r; p <= r;'), ['r']],
  ['always_latch', verilog('logic [3:0] r;', 'if (c[0]) r = c[7:4]; q = r; p = r;', 'always_latch'), ['r']],
  ['an output that is the latch', verilog('', 'if (c[0]) q = c[7:4]; p = q;'), ['q']],
  ['a Verilog loop, bit by bit', verilog('reg [3:0] r; integer i;', 'for (i = 0; i < 4; i = i + 1) if (c[i]) r[i] = c[i + 4]; q = r; p = r;'), EACH.map((i) => `r [${i}]`)],
  ['its own value on one side', verilog('reg [3:0] r;', 'r = c[0] ? c[7:4] : r; q = r; p = r;'), ['r']],
  ["a named block's variable", verilog('', 'begin : b reg [3:0] r; if (c[0]) r = c[7:4]; q = r; p = r; end'), ['p0_v0']],
];

async function latches(files) {
  const lines = [];
  await yosysNode(['-p', 'read_verilog -sv t.v; proc; opt'], { 't.v': toVerilog(designOf(files, 't')).text }, (l) => lines.push(l));
  return lines.filter((l) => /^Warning: (?!Replacing memory)/.test(l)).map((l) => /^Warning: Latch inferred for signal `\\t\.\\(.*?)' from/.exec(l)?.[1] ?? l).sort();
}

// the values of q and p on both engines for a run of inputs, but those not known yet (a latch not opened so far): those that
// differ from want(sim's values)
async function differences(files, want = (v) => v) {
  const d = designOf(files, 't'), sim = new Simulator(d, {}), ports = new Map(d.top.ports.map((x) => [x.name, x.sig])), e = await compiledOf(files, 't'), wrong = [];
  let x = 7, known = 0;
  for (let i = 0; i < 400; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    const c = i ? (x >>> 16) & 255 : 255;
    sim.force(ports.get('c'), V.fromInt(BigInt(c), 8, false));
    sim.run((i + 1) * 1000);
    e.set('c', c);
    e.cycle(1);
    const got = want(Object.fromEntries(['q', 'p'].map((n) => [n, V.toBin(ports.get(n).val)])));
    for (const n of ['q', 'p']) if (/^[01]+$/.test(got[n]) && ++known && Number(e.get(n)).toString(2).padStart(4, '0') !== got[n]) wrong.push(`turn ${i}, c = ${c}: ${n} is ${e.get(n)}, not ${got[n]}`);
  }
  assert.ok(known > 700, `${known} values known`);
  return wrong.slice(0, 3);
}

for (const [name, files, names] of FORMS) {
  test(`#10745 a latched variable read after it is assigned: ${name}`, async () => {
    assert.deepEqual(designOf(files, 't').diags, []);
    assert.deepEqual(await differences(files), []);
    assert.deepEqual(await latches(files), names);
    assert.deepEqual(toVerilog(designOf(files, 't')).warnings, []);
  });
}

test('#10745 read before and after it is assigned: the latch both times', async () => {
  // (in the simulator p has the value of the run before: a latch that is open has none but its data)
  for (const files of [vhdl(R, "p <= r; if c(0) = '1' then r := c(7 downto 4); end if; q <= r;"), verilog('reg [3:0] r;', 'p = r; if (c[0]) r = c[7:4]; q = r;')]) {
    assert.deepEqual(await differences(files, ({ q }) => ({ q, p: q })), []);
  }
});

test('#10745 a variable assigned on every path, or not read after its assignments: no block of its own', () => {
  const blocks = (files) => toVerilog(designOf(files, 't')).text.match(/always @\*/g).length;
  for (const body of [
    "r := \"0000\"; if c(0) = '1' then r := c(7 downto 4); end if; q <= r; p <= r;",
    "if c(0) = '1' then r := c(7 downto 4); else r := c(3 downto 0); end if; q <= r; p <= r;",
    'for i in 0 to 3 loop r(i) := c(7 - i); end loop; q <= r; p <= r;',
    'case c(0) is when \'1\' => r := c(7 downto 4); when others => r := "0000"; end case; q <= r; p <= r;',
    "p <= r; if c(0) = '1' then r := c(7 downto 4); q <= r; end if;",
  ]) assert.equal(blocks(vhdl(R, body)), 1, body);
  assert.equal(blocks(verilog('reg [3:0] r;', 'case (c[0]) 0: r = c[7:4]; 1: r = c[3:0]; endcase q = r; p = r;')), 1);
  assert.equal(blocks(vhdl(R, "if c(0) = '1' then r := c(7 downto 4); end if; q <= r; p <= r;")), 2);
});

// the loops and the cases of Verilog whose turns, or choices, depend on a width or on a sign: [name, its variable, the statement]; r is
// given by the condition before it, or keeps its value
const NO_TURN = [
  ['a first value cut to no turn', 'reg [1:0] i;', 'for (i = 4; i > 0; i = i - 1) r = c[3:0];'],
  ['a negative value in an unsigned variable', 'reg [2:0] i;', 'for (i = -1; i < 0; i = i + 1) r = c[3:0];'],
  ['a value past the sign', 'reg signed [2:0] i;', 'for (i = 5; i > 0; i = i - 1) r = c[3:0];'],
  ['a byte past its sign', 'byte i;', 'for (i = 200; i > 0; i = i - 1) r = c[3:0];'],
  ['an unsigned comparison of a negative value', 'integer i;', "for (i = -1; i < 4'd4; i = i + 1) r = c[3:0];"],
  ['a step that wraps', 'reg [1:0] i;', 'for (i = 3; i != 1; i = i + 1) if (i == 4) r = c[3:0];'],
];
for (const [name, decl, body] of NO_TURN) {
  test(`#11871 a loop that leaves the variable as it was: ${name}`, async () => {
    const files = verilog(`reg [3:0] r; ${decl}`, `if (c[0]) r = c[7:4]; ${body} q = r; p = ~r;`);
    assert.deepEqual(designOf(files, 't').diags, []);
    assert.deepEqual(await differences(files), []);
    assert.deepEqual(await latches(files), ['r']);
    assert.deepEqual(toVerilog(designOf(files, 't')).warnings, []);
  });
}

const NOT_ALL = [
  ['a choice wider than the selector', 'c[1:0]', '0: r = c[7:4]; 1: r = c[3:0]; 3: r = c[5:2]; 4: r = 4\'d0;'],
  ['a negative choice of an unsigned selector', 'c[1:0]', '0: r = c[7:4]; 1: r = c[3:0]; -1: r = 4\'d0; 2\'d3: r = c[5:2];'],
  ['a choice said twice, by its sign', '$signed(c[1:0])', "2'sd0: r = c[7:4]; 2'sd1: r = c[3:0]; -1: r = c[5:2]; 2'sd3: r = 4'd0;"],
];
for (const [name, sel, items] of NOT_ALL) {
  test(`#11874 a case that leaves the variable as it was: ${name}`, async () => {
    const files = verilog('reg [3:0] r;', `case (${sel}) ${items} endcase q = r; p = ~r;`);
    assert.deepEqual(await differences(files), []);
    assert.deepEqual(await latches(files), ['r']);
    assert.deepEqual(toVerilog(designOf(files, 't')).warnings, []);
  });
}

test('#11871, #11874 a loop whose turns come, a case with every value of its selector: the variable assigned on every path, no latch', async () => {
  for (const [decl, body] of [
    ['reg [1:0] i;', 'for (i = 5; i < 2; i = i + 1) r = c[3:0];'],
    ['reg signed [2:0] i;', 'for (i = 5; i < 0; i = i + 1) r = c[3:0];'],
    ['reg [1:0] i;', 'for (i = 2; i != 1; i = i + 1) if (i == 0) r = c[3:0];'],
    ['', "case ($signed(c[1:0])) 2'sd0: r = c[7:4]; 2'sd1: r = c[3:0]; 2'sd3: r = c[5:2]; 2'sd2: r = 4'd0; endcase"],
    ['', "case (c[1:0]) 0: r = c[7:4]; 1: r = c[3:0]; 2: r = c[5:2]; 3: r = 4'd0; 4: r = 4'd1; endcase"],
  ]) {
    const files = verilog(`reg [3:0] r; ${decl}`, `${body} q = r; p = ~r;`);
    assert.deepEqual(await differences(files), [], body);
    assert.deepEqual(await latches(files), [], body);
    assert.equal(toVerilog(designOf(files, 't')).text.match(/always @\*/g).length, 1, body);
  }
});
