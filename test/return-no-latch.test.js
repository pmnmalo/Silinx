// What is assigned on every path where a return, an exit or a next leaves early is no latch, and none is said (#11774): the
// synthesis writes such a statement with flags, which Yosys does not see cover every case, so it warned of a latch that it took
// away later; a loop left early too (#11817). What a path does leave unassigned is still a latch, with its warning. Each circuit is simulated beside its source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { primitiveSources } from '../core/unisim.js';
import { synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { postSynthesisModels } from '../core/sim-model.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { diffSynth } from './diff-synth.js';

const vhdl = (decl, process, out = 's') => ({ path: 'e.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity e is port (d : in std_logic_vector(5 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture a of e is type four is array (0 to 3) of std_logic; signal s : std_logic_vector(3 downto 0); signal b : bit; signal w : four; begin
  process (d) ${decl} begin ${process} end process;
  q <= ${out};
end;
` });
const sv = (decl, body) => ({ path: 'e.sv', lang: 'verilog', text: `module e(input [5:0] d, output reg [3:0] q);
  ${decl}
  always_comb begin ${body} end
endmodule
` });
const lines = r => r.warnings.map(w => /Latch inferred for signal `\\e\.\\([^']+)'/.exec(w)?.[1] ?? w).sort();
const synth = async src => {
  const d = elaborate(compile([src]), 'e');
  return { bitStarts: synthesisInput(d).bitStarts, r: await synthesizeOpen(d, { family: 'spartan3e', run: yosysNode }) };
};
// the source and the circuit's model as d changes, one bit at a time (a latch's gate and its data together are a race): how often they differ
function differ(src, r) {
  const model = { path: 'm.v', lang: 'verilog', text: postSynthesisModels(r, { top: 'e' }).verilog.replace(/\be\b/g, 'made') };
  const tb = { path: 'tb.v', lang: 'verilog', text: `module tb; reg [5:0] d = 6'h0f; reg [14:0] l = 15'h2ACE; wire [3:0] want, got; integer i, bad = 0;
  e a (.d(d), .q(want)); made b (.d(d), .q(got));
  initial begin #200 d = 6'h30; #100 d = 6'h10; #100 d = 6'h00;
    for (i = 0; i < 600; i = i + 1) begin repeat (3) l = {l[13:0], l[14] ^ l[13]}; #100 d = d ^ (6'd1 << l[5:0] % 6); #100 if (want !== got) bad = bad + 1; end $display("%0d", bad); end
endmodule
` }, all = [src, model, tb];
  const sim = new Simulator(elaborate(compile([...primitiveSources(all), ...all]), 'tb'));
  sim.run(2e8);
  return sim.log.map(x => x.text);
}

const NONE = {
  'a procedure\'s return, the signal given on both ways': vhdl('procedure w is begin if d(4) = \'1\' then s <= d(3 downto 0); return; end if; s <= not d(3 downto 0); end;', 'w;'),
  'a signal that is its parameter, two returns': vhdl(`procedure w(signal y : out std_logic_vector; v : in std_logic_vector) is begin
    if d(4) = '1' then y <= v; return; elsif d(5) = '1' then y <= "0110"; return; end if; y <= not v; end;`, 'w(s, d(3 downto 0));'),
  'a return in a case, and in a procedure called by another': vhdl(`procedure w is begin case d(5 downto 4) is when "00" => s <= "0001"; return; when "01" => s <= d(3 downto 0); return; when others => null; end case; s <= "1010"; end;
    procedure v is begin w; end;`, 'v;'),
  'a variable of the process, given by its procedure': vhdl('variable x : std_logic_vector(3 downto 0); procedure w is begin if d(4) = \'1\' then x := d(3 downto 0); return; end if; x := "0011"; end;', 'w; s <= x;'),
  'an array of bits': vhdl('procedure g is begin if d(4) = \'1\' then w <= "0110"; return; end if; w(0) <= d(0); w(1) <= d(1); w(2) <= d(2); w(3) <= d(3); end;', 'g;', 'w(0) & w(1) & w(2) & w(3)'),
  'a loop left by a return, a value after it (#11817)': vhdl('procedure p is begin for i in 0 to 3 loop if d(i) = \'1\' then s <= (others => d(4)); return; end if; end loop; s <= "0110"; end;', 'p;'),
  'a loop left by an exit, the signal given before it (#11817)': vhdl('', "for i in 0 to 3 loop s <= (0 => d(5), others => d(i)); exit when d(4) = '1'; end loop;"),
  'a loop\'s exit and next, each bit given by its turn or before': vhdl('', `for i in 0 to 3 loop if d(i) = '1' then s(i) <= d(4); next; end if; s(i) <= d(5); end loop;`),
  'a loop left by an exit after a variable that is then read': vhdl('variable x : std_logic_vector(3 downto 0);', "for i in 0 to 3 loop x := (0 => d(5), others => d(i)); exit when d(4) = '1'; end loop; s <= x;"),
  'SystemVerilog, a break after a variable that is then read: written by one block': sv('logic [3:0] x;', 'for (int i = 0; i < 4; i++) begin x = {3{d[i]}} ^ d[5:3]; if (d[4]) break; end q = x;'),
  'SystemVerilog, a task\'s return': sv('task w(input [5:0] v); if (v[4]) begin q = v[3:0]; return; end q = ~v[3:0]; endtask', 'w(d);'),
};
for (const [name, src] of Object.entries(NONE)) {
  test(`#11774 ${name}: no latch, no warning, the source's behaviour`, { timeout: 120000 }, async () => {
    const { r } = await synth(src);
    assert.deepEqual(lines(r).filter(w => !/Replacing memory/.test(w)), []);
    assert.equal(Object.values(JSON.parse(r.files['e.json']).modules.e.cells).filter(c => /^(LD|FD)/.test(c.type)).length, 0);
    assert.deepEqual(differ(src, r), ['0']);
  });
}

// [name, source, the latches said]
const REAL = [
  ['a return before the assignment', vhdl('procedure w is begin if d(4) = \'0\' then return; end if; s <= d(3 downto 0); end;', 'w;'), ['s']],
  ['a return in a case, one choice assigning nothing', vhdl('procedure w is begin case d(5 downto 4) is when "00" => s <= d(3 downto 0); return; when "01" => return; when others => null; end case; end;', 'w;'), ['s']],
  ['some bits only', vhdl('procedure w is begin s(3 downto 1) <= "010"; if d(4) = \'1\' then return; end if; s(0) <= d(0); end;', 'w;'), ['s [0]']],
  ['an exit before the rest of the turns', vhdl('', 'for i in 0 to 3 loop exit when d(i) = \'1\'; s(i) <= d(4); end loop;'), ['s [0]', 's [1]', 's [2]', 's [3]']],
];
for (const [name, src, said] of REAL) {
  test(`#11774 ${name}: the latch stays, with its warning, the source's behaviour`, { timeout: 120000 }, async () => {
    const { r } = await synth(src);
    assert.deepEqual(lines(r), said);
    assert.ok(Object.values(JSON.parse(r.files['e.json']).modules.e.cells).some(c => /^LD/.test(c.type)));
    assert.deepEqual(differ(src, r), ['0']);
  });
}

test('#11774 a VHDL bit so given has no start of its own on the Spartan-3E (#11567), one that a return leaves has', { timeout: 60000 }, async () => {
  const of = body => synthesisInput(elaborate(compile([vhdl(`procedure w is begin ${body} end;`, 'w;', '"000" & to_stdulogic(b)')]), 'e')).bitStarts;
  assert.deepEqual(of('if d(4) = \'1\' then b <= to_bit(d(0)); return; end if; b <= to_bit(d(1));'), []);
  assert.deepEqual(of('if d(4) = \'1\' then return; end if; b <= to_bit(d(1));'), ['b']);
});

// The proof that every path assigns, that a start at no value rests on: a wrong one would give a circuit with no value where the
// source keeps the old one. [name, source, whether every path does assign]
const LEFT = 'if (v[5]) begin q = 0; return; end ', LEAVES = 'if d(5) = \'1\' then s <= "1111"; return; end if; ';
const task = (body, before = '') => sv(`${before} task t(input [5:0] v); integer i; ${LEFT}${body} endtask`, 't(d);');
const proc = body => vhdl(`procedure w is begin ${LEAVES}${body} end;`, 'w;');
const PROOFS = [
  ['a for loop', task('for (i = 0; i < 4; i = i + 1) q[i] = v[i];'), true],
  ['a for loop whose body moves its variable', task('for (i = 0; i < 4; i = i + 1) begin q[i] = v[i]; i = i + 1; end'), false],
  ['a for loop whose variable a task moves', sv(`integer n; task m; n = n + 1; endtask task t(input [5:0] v); ${LEFT}for (n = 0; n < 4; n = n + 1) begin q[n] = v[n]; m; end endtask`, 't(d);'), false],
  ['a function that writes outside itself', sv(`integer n; function f(input c); n = c; return c; endfunction task t(input [5:0] v); integer i; ${LEFT}for (i = 0; i < 4; i = i + 1) q[i] = f(v[4]); endtask`, 't(d);'), false],
  ['a task that changes its argument', task('o(0, v); o(1, v); o(2, v); o(3, v);', 'task o(input integer n, input [5:0] v); if (v[4]) n = n ^ 1; q[n] = v[0]; endtask'), false],
  ['a case with every value', task('case (v[4]) 0: q = v[3:0]; 1: q = 5; endcase'), true],
  ['a case with an x for a value', task('case (v[4]) 1\'b0: q = v[3:0]; 1\'bx: q = 5; endcase'), false],
  ['a unique case that lists two values of four', task('unique case (v[4:3]) 0: q = v[3:0]; 1: q = 5; endcase'), false],
  ['a priority case that lists two values of four', task('priority case (v[4:3]) 0: q = v[3:0]; 1: q = 5; endcase'), false],
  ['a VHDL case with the four values of two bits', proc('case d(4 downto 3) is when "00" => s <= d(3 downto 0); when "01" => s <= "0101"; when "10" => s <= "0111"; when "11" => s <= "0001"; end case;'), true],
  ['a VHDL case with two of them', proc('case d(4 downto 3) is when "00" => s <= d(3 downto 0); when "01" => s <= "0101"; end case;'), false],
];
for (const [name, src, sure] of PROOFS) {
  test(`#11774 ${name}: every path ${sure ? 'assigns, a start at no value' : 'is not shown to assign, no such start'}`, () => {
    const { text } = synthesisInput(elaborate(compile([src]), 'e'));
    assert.equal(/^ {4}[sq] <?= \{4\{1'bx\}\};$/m.test(text), sure, text);
  });
}

test('#11774 a VHDL case of an enumeration and of an integer range: all its values, or not', () => {
  const of = (type, body) => /^ {4}s <= \{4\{1'bx\}\};$/m.test(synthesisInput(elaborate(compile([{ path: 'e.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity e is port (clk : in std_logic; i : in integer range 0 to 5; d : in std_logic_vector(5 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture a of e is type t is (a0, b0, c0); signal e0 : t := a0; signal s : std_logic_vector(3 downto 0); begin
  process (clk) begin if rising_edge(clk) then if e0 = a0 then e0 <= b0; elsif e0 = b0 then e0 <= c0; else e0 <= a0; end if; end if; end process;
  process (d, i, e0) procedure w is begin ${LEAVES}case ${type} is ${body} end case; end; begin w; end process;
  q <= s;
end;
` }]), 'e')).text);
  const two = 'when a0 => s <= d(3 downto 0); when b0 => s <= "0101";', some = 'when 0 => s <= d(3 downto 0); when 1 to 3 => s <= "0101";';
  assert.deepEqual([of('e0', `${two} when c0 => s <= "0111";`), of('e0', two), of('i', `${some} when 5 downto 4 => s <= "0111";`), of('i', some)], [true, false, true, false]);
});

test('#11774 what is not shown to be assigned keeps its value in the circuit as in the source', { timeout: 120000 }, async () => {
  const { r } = await synth(PROOFS.at(-1)[1]);
  assert.deepEqual(differ(PROOFS.at(-1)[1], r), ['0']);
});

// a signal of a Verilog module that every path gives and that is then read: the block had worked on a copy of it too, and the start at no
// value went to the signal, which had two drivers (an input tied to x, or a warning). The netlist beside the source, its exact warnings
const G = 'task automatic g(input b, c, d); if (b) begin v = {c, d}; return; end v = {d, c}; endtask', V = 'logic [1:0] v;';
const module = (decl, body, rest = '', ports = 'output logic [1:0] y') => ({ path: 't.sv', lang: 'verilog', text: `module t (input a, b, c, d, ${ports});
  ${decl}
  always @* begin ${body} end
  ${rest}
endmodule
` });
const READ = {
  'then an if': module(`${V} ${G}`, 'g(b, c, d); if (a) v = {d, d}; y = v;'),
  'a bit then an input\'s': module(`${V} ${G}`, 'g(b, c, d); v[0] = c; if (a) v[1] = d; y = v;'),
  'its values the inputs': module(`${V} ${G.replace('v = {d, c}', 'v = {c, d}')}`, 'g(b, c, d); if (a) v[0] = d; y = v;'),
  'a bit then a constant': module(`${V} ${G}`, 'g(b, c, d); v[0] = 1; if (a) v[1] = d; y = v;'),
  'read outside the block too': module(`${V} logic [1:0] z; ${G}`, 'g(b, c, d); if (a) v = {d, d}; z = v;', 'assign y = z ^ v;'),
  'an output': module(G, 'g(b, c, d); v[0] = c; if (a) v[1] = d; y = ~v;', '', 'output logic [1:0] y, output logic [1:0] v'),
  // (the turn that breaks is never made: no flag is set in the text)
  'under a break never taken': module(`logic v; task automatic g(); integer i; if (b) v = b; for (i = 2; i < 5; i = i + 1) begin v = 1'b0; if (i == 3) break; i = i + 3; end endtask`, 'g(); y = {v, a};'),
  'beside one that keeps its value': module(`${V} logic r;`, 'for (int i = 0; i < 2; i++) begin v = {c ^ i[0], d}; if (b) break; end if (a) r = v[0]; y = {r, v[1]};'),
};
for (const [name, src] of Object.entries(READ)) {
  test(`#11774 a signal given on every path, then read, has one driver: ${name}`, { timeout: 120000 }, async () => {
    const r = await diffSynth({ name: 't', sources: [src], top: 't', sim: { cycles: 150 }, seed: 2 });
    assert.deepEqual([r.status, r.reason ?? null], ['pass', null]);
    assert.deepEqual(r.warnings.map(w => /Latch inferred for signal `\\t\.\\(\S+)'/.exec(w)?.[1] ?? w), name.startsWith('beside') ? ['r'] : []);
  });
}
