// Verify and the lines a synthesis skips (#9837, core/translate-off.js): between translate_off and translate_on, the
// simulation's alone. Verify Equivalence and Verify Assertions prove the design that is built: a register's second always
// block there (as the generated Verilog has, #9692, #9741) gives no latch, a constant shortened there for the simulation
// changes no verdict; the assertions written there are proved all the same, with a warning when other lines there change
// the design. In Verilog and in VHDL, the warnings exact.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { verifyEquivalence } from '../core/verify.js';
import { verifyAssertions, assertMessages } from '../core/verify-assert.js';
import { verifyComposed } from '../core/verify-compose.js';
import { assertionDesign } from '../core/verify-sim-lines.js';

const OFF = '  // synthesis translate_off', ON = '  // synthesis translate_on';
const v = (name, text) => ({ path: `src/${name}.v`, lang: 'verilog', text });
const equal = (srcs, top, reference, more = {}) => verifyEquivalence(srcs, { top, reference, run: yosysNode, ...more });
const proved = (srcs, top) => verifyAssertions(srcs, { top, run: yosysNode });
const verdict = r => [r.status, r.warnings, r.errors];

// a counter with an asynchronous reset, that stops at 9; `held`: its reset followed while it is held, in simulation
const cnt = (name, { held = false, extra = '' } = {}) => v(name, `module ${name} (input clk, input rst, input en, output [3:0] q);
  reg [3:0] c = 0;
  assign q = c;
  always @(posedge clk or posedge rst) if (rst) c <= 0; else if (en && c != 9) c <= c + 4'd1;
${held ? `${OFF}\n  always @(rst) if (rst) c <= 0;\n${ON}\n` : ''}${extra}endmodule
`);
// a counter that goes back to 0 after its last value, 9; `fast`: after 3 in simulation
const wrap = (name, last, { fast = false, extra = '' } = {}) => v(name, `${fast ? `// synthesis translate_off\n\`define FAST_${name}\n// synthesis translate_on\n` : ''}module ${name} (input clk, input en, output [3:0] q);
\`ifdef FAST_${name}
  localparam LAST = 3;
\`else
  localparam LAST = ${last};
\`endif
  reg [3:0] c = 0;
  assign q = c;
  always @(posedge clk) if (en) c <= (c == LAST) ? 4'd0 : c + 4'd1;
${extra}endmodule
`);

test('#9837 Verify Equivalence: a register\'s second always block of the simulation gives no latch, in the module or in its reference', async () => {
  const srcs = [cnt('cnt', { held: true }), cnt('cnt_ref')];
  assert.deepEqual(verdict(await equal(srcs, 'cnt', 'cnt_ref')), ['proved', [], []]);
  assert.deepEqual(verdict(await equal(srcs, 'cnt_ref', 'cnt')), ['proved', [], []]);
  // the reference's own sources (the grading's)
  assert.deepEqual(verdict(await equal([cnt('cnt')], 'cnt', 'cnt', { referenceSources: [cnt('cnt', { held: true })] })), ['proved', [], []]);
});

test('#9837 Verify Equivalence: a constant shortened for the simulation, the verdict that of the design that is built', async () => {
  const srcs = [wrap('slow', 9, { fast: true }), wrap('nine', 9), wrap('three', 3)];
  assert.deepEqual(verdict(await equal(srcs, 'slow', 'nine')), ['proved', [], []]);
  // (proved, before: the simulation's design)
  const r = await equal(srcs, 'slow', 'three');
  assert.deepEqual([...verdict(r), r.cycle, r.differs], ['failed', [], [], 5, ['q']]);
});

const NINE = '  always @* assert (c <= 9) else $error("c above 9");\n', FIVE = '  always @* assert (c <= 5) else $error("c above 5");\n';

test('#9837 Verify Assertions: no latch of the simulation\'s always block, whole and part by part', async () => {
  const c = cnt('cnt', { held: true, extra: NINE });
  assert.deepEqual(verdict(await proved([c], 'cnt')), ['proved', [], []]);
  const two = v('two', 'module two (input clk, input rst, input en, output [3:0] q);\n  cnt u1 (.clk(clk), .rst(rst), .en(en), .q(q));\nendmodule\n');
  const r = await verifyComposed([two, c], { top: 'two', run: yosysNode });
  assert.deepEqual([...verdict(r), r.parts.map(p => [p.module, p.status])], ['proved', [], [], [['cnt', 'proved']]]);
});

test('#9837 Verify Assertions: a constant shortened for the simulation, the assertion that fails in what is built found, and replayed', async () => {
  const r = await proved([wrap('slow', 9, { fast: true, extra: '  always @* assert (c <= 3) else $error("c above 3");\n' })], 'slow');
  assert.deepEqual([...verdict(r), r.failure?.text], ['failed', [], [], 'c above 3']);
});

test('#9837 Verify Assertions: the assertions between translate_off and translate_on are proved, beside a second always block there', async () => {
  const at = text => `${OFF}\n${text}${ON}\n`;
  const ok = await proved([cnt('cnt', { held: true, extra: at(NINE) })], 'cnt');
  assert.deepEqual([...verdict(ok), ok.asserts], ['proved', [], [], 1]);
  const bad = await proved([cnt('cnt', { held: true, extra: at(FIVE) })], 'cnt');
  assert.deepEqual([...verdict(bad), bad.failure?.text], ['failed', [], [], 'c above 5']);
  // with a register of its own there, which nothing else drives
  const last = await proved([cnt('cnt', { extra: at(`  reg [3:0] was = 0;\n  always @(posedge clk) was <= c;\n${'  always @* assert (was <= 9) else $error("was above 9");\n'}`) })], 'cnt');
  assert.deepEqual([...verdict(last), last.asserts], ['proved', [], [], 1]);
});

test('#9837 assertions there beside lines that change the design: a warning says from which line; an instance of theirs changes nothing', async () => {
  const at = text => `${OFF}\n${text}${ON}\n`, THREE = '  always @* assert (c <= 3) else $error("c above 3");\n';
  const W = (file, line) => `the proof read simulation-only lines (synthesis translate_off) that change the design: ${file} from line ${line}. Write the assertions outside them to prove the design that is built`;
  // (the constant shortened there: proved, of the simulation's design)
  const slow = wrap('slow', 9, { fast: true, extra: at(THREE) });
  const r = await proved([slow], 'slow');
  assert.deepEqual(verdict(r), ['proved', [W('src/slow.v', 1)], []]);
  assert.deepEqual(assertMessages(r).filter(m => m.kind === 'warn').map(m => m.text), [`WARNING:Verify - ${W('src/slow.v', 1)}`]);
  // (the same assertion outside them: the design that is built, no warning)
  assert.deepEqual(verdict(await proved([wrap('slow', 9, { fast: true, extra: THREE })], 'slow')), ['failed', [], []]);
  // an assertion's process that drives the design's own register
  const drives = await proved([cnt('cnt', { extra: at('  always @(rst) begin if (rst) c <= 0; assert (c <= 15); end\n') })], 'cnt');
  assert.ok(drives.warnings.includes(W('src/cnt.v', 5)), drives.warnings.join('\n'));
  // a checker's instance there, read by the assertion alone
  const chk = v('chk', 'module chk (input [3:0] x, output bad);\n  assign bad = x > 9;\nendmodule\n');
  const c = await proved([cnt('cnt', { held: true, extra: at('  wire bad;\n  chk u1 (.x(c), .bad(bad));\n  always @* assert (!bad);\n') }), chk], 'cnt');
  assert.deepEqual(verdict(c), ['proved', [], []]);
  // a design that calls a function of its own: nothing changed by its assertion there
  const f = await proved([v('fun', `module fun (input clk, input en, output reg [3:0] c = 0);
  function [3:0] next(input [3:0] x); next = (x == 9) ? 4'd0 : x + 4'd1; endfunction
  always @(posedge clk) if (en) c <= next(c);
${at(NINE)}endmodule
`)], 'fun');
  assert.deepEqual(verdict(f), ['proved', [], []]);
});

test('#9837 Verify Assertions in VHDL: an assertion between translate_off and translate_on proved, or failing with its message', async () => {
  const sat = max => ({ path: 'src/sat.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity sat is port (clk, en : in std_logic; q : out unsigned(3 downto 0)); end sat;
architecture rtl of sat is
  signal c : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if en = '1' and c /= 9 then c <= c + 1; end if;
    end if;
  end process;
  -- synthesis translate_off
  assert c <= ${max} report "c above ${max}" severity error;
  -- synthesis translate_on
  q <= c;
end rtl;
` });
  const ok = await proved([sat(9)], 'sat');
  assert.deepEqual([...verdict(ok), ok.asserts], ['proved', [], [], 1]);
  const bad = await proved([sat(5)], 'sat');
  assert.deepEqual([...verdict(bad), bad.failure?.text], ['failed', [], [], 'c above 5']);
});

test('#9837 only a checker\'s instance between the two comments: its assertion proved, or failing with its message, whole and part by part', async () => {
  const chk = max => v('chk', `module chk (input [3:0] x);\n  always @* assert (x <= ${max}) else $error("x above ${max}");\nendmodule\n`);
  const c = cnt('cnt', { held: true, extra: `${OFF}\n  chk u1 (.x(c));\n${ON}\n` });
  const ok = await proved([c, chk(9)], 'cnt');
  assert.deepEqual([...verdict(ok), ok.asserts], ['proved', [], [], 1]);
  const bad = await proved([c, chk(5)], 'cnt');
  assert.deepEqual([...verdict(bad), bad.failure?.text], ['failed', [], [], 'x above 5']);
  const two = v('two', 'module two (input clk, input rst, input en, output [3:0] q);\n  cnt u1 (.clk(clk), .rst(rst), .en(en), .q(q));\nendmodule\n');
  const r = await verifyComposed([two, c, chk(9)], { top: 'two', run: yosysNode });
  assert.deepEqual([...verdict(r), r.parts.map(p => [p.module, p.status])], ['proved', [], [], [['cnt', 'proved']]]);
});

test('#9837 a liveness property between the two comments: one to prove', async () => {
  const r = await proved([v('tog', `module tog (input clk, output reg t = 0);\n  always @(posedge clk) t <= ~t;\n${OFF}\n  assert property (@(posedge clk) s_eventually t);\n${ON}\nendmodule\n`)], 'tog');
  assert.deepEqual([r.lives, r.status === 'error', r.warnings], [1, false, []]);
});

test('#9837 assertionDesign: read as synthesis does unless there is more to prove whole; the word in a comment, or an error there, is no reason', async () => {
  const texts = (srcs, top) => assertionDesign(srcs, top).read.map(s => /translate_off/.test(s.text));
  const plain = cnt('cnt', { extra: NINE }), inside = cnt('cnt', { extra: `${OFF}\n${NINE}${ON}\n` });
  assert.deepEqual(texts([plain], 'cnt'), [false]);
  assert.deepEqual(texts([inside], 'cnt'), [true]);
  assert.deepEqual(texts([cnt('cnt', { held: true, extra: NINE })], 'cnt'), [false]);
  assert.deepEqual(texts([cnt('cnt', { extra: `${NINE}${OFF}\n  always @* assert (c <= nothing);\n${ON}\n` })], 'cnt'), [false]);
  // (the word alone, beside a shortened constant: the design that is built, its assertion failing, no warning)
  const word = wrap('slow', 9, { fast: true, extra: `${OFF}\n  // assert nothing here, assume nothing\n${ON}\n  always @* assert (c <= 3) else $error("c above 3");\n` });
  assert.deepEqual(texts([word], 'slow'), [false]);
  assert.deepEqual(verdict(await proved([word], 'slow')), ['failed', [], []]);
});
