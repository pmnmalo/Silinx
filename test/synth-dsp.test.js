// Tests: the registers a DSP48E1 (7-series) or a DSP48A1 (Spartan-6) cannot take, left in flip-flops
// (packages/silinx-fpga/src/synth-dsp.js, #9416, #9551): each kind of register of the DSP with a bit that starts at 1, beside
// the bits the DSP takes (Yosys stopped on an assert) or among them, and an output register reset to a value other than 0
// (reset to 0); and the bits a DSP leaves of a register it takes in part, their initial value 0 kept (#9553). Each netlist is simulated beside its source from time 0, before the first clock edge, with the UNISIM models.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { Simulator } from '../core/simulator.js';
import { XC7 } from '../packages/silinx-fpga/src/open-flow-xc7.js';
import { synthesizeVerilog, yosysFiles, outputs } from '../packages/silinx-fpga/src/synth-open.js';
import { yosysNode, yosysWorkers } from '../packages/silinx-fpga/src/synth-open-node.js';
import { dspSteps, DSP_FILES } from '../packages/silinx-fpga/src/synth-dsp.js';
import { asText } from '../packages/silinx-fpga/src/synth-open-yosys.js';
import { example } from './examples-lib.mjs';

const run = yosysWorkers();
// a design's ports: name -> width (clk, rst and ce always there), its output q
const verilog = (ports, body) => ({ ports, lang: 'verilog', text: `module top(input clk, input rst, input ce, ${Object.entries(ports)
  .map(([n, w]) => `${n === 'q' ? 'output' : 'input'} [${w - 1}:0] ${n}`).join(', ')});\n${body}\nendmodule\n` });
const vhdl = (ports, decl, body) => ({ ports, lang: 'vhdl', text: `library IEEE; use IEEE.STD_LOGIC_1164.ALL; use IEEE.NUMERIC_STD.ALL;
entity top is port (clk, rst, ce : in std_logic; ${Object.entries(ports).map(([n, w]) => `${n} : ${n === 'q' ? 'out' : 'in'} std_logic_vector(${w - 1} downto 0)`).join('; ')}); end top;
architecture rtl of top is ${decl} begin
${body}
end rtl;
` });

const AB = { a: 16, b: 16 };
// an output register of w bits reset to `value`, of a product or of `next`
const resetP = (ins, w, value, enable = '', reset = 'rst', next = 'a*b') => verilog({ ...ins, q: w },
  `reg [${w - 1}:0] r; always @(posedge clk) if (${reset}) r <= ${value}; else ${enable}r <= ${next}; assign q = r;`);
// [the design, its DSPs' registers on the 7-series, on the Spartan-6 ('' a DSP with none), true when every
// flip-flop's INIT is to be known (the flip-flops' models take an unknown one as 0)]
const KINDS = {
  'the issue\'s: P of a 32-bit product, its low bits starting at 1': [verilog({ a: 32, q: 32 },
    'reg [31:0] r = 3; always @(posedge clk) r <= r*a; assign q = r;'), ['', '', ''], ['', '', '']],
  'P, starting at 5 (never packed)': [verilog({ ...AB, q: 32 },
    'reg [31:0] r = 5; always @(posedge clk) r <= a*b; assign q = r;'), [''], ['']],
  'M or P, a bit of the register beside the product\'s': [verilog({ ...AB, f: 1, q: 33 },
    'reg [32:0] r = 33\'h100000000; wire [31:0] p = a*b; always @(posedge clk) r <= {f, p}; assign q = r;'), [''], ['']],
  'A, two registers': [verilog({ a: 17, b: 16, q: 32 },
    'reg [16:0] r = 17\'h10000, s = 17\'h10000; wire [31:0] p = s[15:0]*b; always @(posedge clk) begin r <= a; s <= r; end assign q = p ^ s[16];'), [''], ['']],
  'D, before the pre-adder': [verilog({ ...AB, d: 17, q: 33 },
    'reg [15:0] ar = 0, br = 0; reg [16:0] dr = 17\'h10000, ad = 0; reg [32:0] m = 0, r = 0;\n'
    + 'always @(posedge clk) begin ar <= a; br <= b; dr <= d; ad <= ar+dr[15:0]; m <= ad*br; r <= m^dr[16]; end assign q = r;'), ['AD1 A1 B1 M1'], ['A11 B11 M1']],
  'AD, after the pre-adder': [verilog({ ...AB, d: 16, f: 1, q: 33 },
    'reg [15:0] ar = 0, br = 0, dr = 0; reg [17:0] ad = 18\'h20000; reg [32:0] m = 0, r = 0;\n'
    + 'always @(posedge clk) begin ar <= a; br <= b; dr <= d; ad <= {f, {1\'b0, ar}+{1\'b0, dr}}; m <= ad[16:0]*br; r <= m^ad[17]; end assign q = r;'), ['B1 M1'], ['B11 M1']],
  'M, before the post-adder': [verilog({ ...AB, c: 32, f: 1, q: 33 },
    'reg [32:0] m = 33\'h100000000, r = 0; wire [31:0] p = a*b; always @(posedge clk) begin m <= {f, p}; r <= {m[32], m[31:0]+c}; end assign q = r;'), [''], ['']],
  'C': [verilog({ ...AB, c: 33, q: 33 },
    'reg [32:0] r = 33\'h100000000; wire [31:0] p = a*b+r[31:0]; always @(posedge clk) r <= c; assign q = {r[32], p};'), [''], ['']],
  'P of a multiply-accumulate': [verilog({ ...AB, f: 1, q: 41 },
    'reg [40:0] s = 41\'h10000000000; always @(posedge clk) begin s[39:0] <= s[39:0]+a*b; s[40] <= f; end assign q = s;'), [''], ['']],
  'P, with a reset and a clock enable, starting at its reset value, 5': [verilog({ a: 32, b: 32, q: 32 },
    'reg [31:0] r = 5; always @(posedge clk) if (rst) r <= 5; else if (ce) r <= a*b; assign q = r;'), ['', '', ''], ['', '', '']],
  'M, reset to 5': [verilog({ ...AB, q: 32 },
    'reg [31:0] r; always @(posedge clk) if (rst) r <= 5; else r <= a*b; assign q = r;'), [''], ['']],
  'M, reset to 5, with a clock enable': [verilog({ ...AB, q: 32 },
    'reg [31:0] r; always @(posedge clk) if (rst) r <= 5; else if (ce) r <= a*b; assign q = r;'), [''], ['']],
  'P of a multiply-accumulate, reset to 9': [verilog({ ...AB, q: 40 },
    'reg [39:0] s; always @(posedge clk) if (rst) s <= 9; else s <= s+a*b; assign q = s;'), [''], ['']],
  'P of a 32-bit product reset to 5: its high part, reset to 0, still in a DSP': [verilog({ a: 32, b: 32, q: 32 },
    'reg [31:0] r; always @(posedge clk) if (rst) r <= 5; else r <= a*b; assign q = r;'), ['', '', 'P1'], ['', '', 'P1']],
  'M, reset to all ones': [resetP(AB, 32, "32'hffffffff"), [''], ['']],
  'M, reset to all ones, with a clock enable': [resetP(AB, 32, "32'hffffffff", 'if (ce) '), [''], ['']],
  'M, reset to all ones by an active-low reset': [resetP(AB, 32, "32'hffffffff", '', '!rst'), [''], ['']],
  'M, reset to 5 by an active-low reset': [resetP(AB, 32, '5', '', '!rst'), [''], ['']],
  'M, reset to 0 by an active-low reset: in the DSP': [resetP(AB, 32, '0', '', '!rst'), ['M1'], ['M1']],
  'P of a multiply-accumulate, reset to all ones': [resetP(AB, 40, "40'hffffffffff", '', 'rst', 'r+a*b'), [''], ['']],
  'P of a multiply-accumulate, reset to all ones, with a clock enable': [resetP(AB, 40, "40'hffffffffff", 'if (ce) ', 'rst', 'r+a*b'), [''], ['']],
  'P of a 32-bit product reset to all ones': [resetP({ a: 32, b: 32 }, 32, "32'hffffffff"), ['', '', ''], ['', '', '']],
  'P of a 32-bit product, its low slice reset to ones': [resetP({ a: 32, b: 32 }, 32, "32'h0001ffff"), ['', '', 'P1'], ['', '', 'P1']],
  'P of a 32-bit product, its high slice reset to ones': [resetP({ a: 32, b: 32 }, 32, "32'hfffe0000"), ['', '', ''], ['', '', '']],
  // (the input registers: their reset value checked by Yosys)
  'A, reset to 9': [verilog({ ...AB, q: 32 },
    'reg [15:0] r; always @(posedge clk) if (rst) r <= 9; else r <= a; assign q = r*b;'), [''], ['']],
  'B, reset to all ones': [verilog({ ...AB, q: 32 },
    'reg [15:0] r; always @(posedge clk) if (rst) r <= 16\'hffff; else r <= b; assign q = a*r;'), [''], ['']],
  'C, reset to 9': [verilog({ ...AB, c: 32, q: 32 },
    'reg [31:0] r; always @(posedge clk) if (rst) r <= 9; else r <= c; assign q = a*b+r;'), [''], ['']],
  'D, reset to 9': [verilog({ ...AB, d: 16, q: 33 },
    'reg [15:0] dr; reg [16:0] ad; wire [32:0] p = ad*b; always @(posedge clk) begin if (rst) dr <= 9; else dr <= d; ad <= a+dr; end assign q = p;'), ['AD1'], ['A11']],
  'AD, reset to 9': [verilog({ ...AB, d: 16, q: 33 },
    'reg [16:0] ad; wire [32:0] p = ad*b; always @(posedge clk) if (rst) ad <= 9; else ad <= a+d; assign q = p;'), [''], ['']],
  'M, starting at and reset to 0: in the DSP': [verilog({ ...AB, q: 32 },
    'reg [31:0] r = 0; always @(posedge clk) if (rst) r <= 0; else r <= a*b; assign q = r;'), ['M1'], ['M1']],
  // (the bits left beside the DSP, #9553: a constant 1 next state would make them constant)
  'M, a bit beside it that starts at 0 and is loaded with 1': [verilog({ ...AB, q: 33 },
    'reg [32:0] r = 0; wire [31:0] p = a*b; always @(posedge clk) r <= {1\'b1, p}; assign q = r;'), ['M1'], ['M1']],
  'M with a clock enable, a bit beside it that starts at 0': [verilog({ ...AB, q: 33 },
    'reg [32:0] r = 0; wire [31:0] p = a*b; always @(posedge clk) if (ce) r <= {1\'b1, p}; assign q = r;'), ['M1'], ['M1']],
  'P of a 32-bit product, starting at 0: its low bits left in flip-flops': [verilog({ a: 32, b: 32, q: 32 },
    'reg [31:0] r = 0; always @(posedge clk) r <= a*b; assign q = r;'), ['', '', 'P1'], ['', '', 'P1'], true],
  'A, a bit beside it that starts at 0 and is loaded with 1': [verilog({ ...AB, q: 32 },
    'reg [16:0] r = 0; wire [31:0] p = r[15:0]*b; always @(posedge clk) r <= {1\'b1, a}; assign q = p ^ r[16];'), ['A1'], ['A11']],
  'C, a bit beside it that starts at 0 and is loaded with 1': [verilog({ ...AB, c: 32, q: 33 },
    'reg [32:0] r = 0; wire [31:0] p = a*b+r[31:0]; always @(posedge clk) r <= {1\'b1, c}; assign q = {r[32], p};'), ['C1'], ['C1']],
  'M and P, a bit beside each that starts at 0': [verilog({ ...AB, c: 32, q: 33 },
    'reg [32:0] m = 0, r = 0; wire [31:0] p = a*b; always @(posedge clk) begin m <= {1\'b1, p}; r <= {m[32], m[31:0]+c}; end assign q = r;'), ['M1 P1'], ['M1 P1']],
  'VHDL: M, a bit beside it that starts at 0 and is loaded with 1': [vhdl({ ...AB, q: 33 }, 'signal r : unsigned(32 downto 0) := (others => \'0\');',
    'process (clk) begin if rising_edge(clk) then r <= \'1\' & (unsigned(a) * unsigned(b)); end if; end process; q <= std_logic_vector(r);'), ['M1'], ['M1']],
  'VHDL: P of a 32-bit product, starting at 3': [vhdl({ a: 32, b: 32, q: 32 }, 'signal r : unsigned(31 downto 0) := x"00000003";',
    'process (clk) begin if rising_edge(clk) then r <= resize(unsigned(a) * unsigned(b), 32); end if; end process; q <= std_logic_vector(r);'), ['', '', ''], ['', '', '']],
  'VHDL: A, two registers': [vhdl({ a: 17, b: 16, q: 32 }, 'signal r, s : unsigned(16 downto 0) := "1" & x"0000"; signal p : unsigned(31 downto 0);',
    'process (clk) begin if rising_edge(clk) then r <= unsigned(a); s <= r; end if; end process; p <= s(15 downto 0) * unsigned(b);\n'
    + 'q <= std_logic_vector(p(31 downto 1)) & (p(0) xor s(16));'), [''], ['']],
  'VHDL: M, reset to 5': [vhdl({ ...AB, q: 32 }, 'signal r : unsigned(31 downto 0);',
    'process (clk) begin if rising_edge(clk) then if rst = \'1\' then r <= x"00000005"; else r <= unsigned(a) * unsigned(b); end if; end if; end process; q <= std_logic_vector(r);'), [''], ['']],
};

const front = d => {
  const fe = flowFrontEnd([{ path: `top.${d.lang === 'vhdl' ? 'vhd' : 'v'}`, lang: d.lang, text: d.text }], 'top', {});
  assert.deepEqual([fe.errors, fe.input().warnings ?? []], [[], []]);
  return fe.input();
};
const FAMILIES = {
  '7-series': input => XC7.synth(input, { run }),
  'Spartan-6': input => synthesizeVerilog(input, { family: 'spartan6', run }),
};
// the registers of a netlist's DSPs in use, one string a DSP, sorted
const packed = json => Object.values(JSON.parse(json).modules.top.cells).filter(c => /^DSP48(E1|A1)$/.test(c.type))
  .map(c => Object.entries(c.parameters).filter(([p, v]) => /^(A|B|C|D|AD|M|P|[AB][01])REG$/.test(p) && parseInt(v, 2))
    .map(([p, v]) => p.replace('REG', '') + parseInt(v, 2)).join(' ')).sort();

// the source and the netlist side by side on random inputs: q compared before the first clock edge, after each edge and
// before the next one, where the source's is known; -> the log ('' none)
function compared(d, netlist) {
  const ports = { clk: 1, rst: 1, ce: 1, ...d.ports }, ins = Object.keys(ports).filter(n => n !== 'q'), w = ports.q;
  const pins = q => Object.keys(ports).map(n => `.${n}(${n === 'q' ? q : n})`).join(', ');
  const gate = netlist.replace(/\bmodule top\b/, 'module gate');
  assert.notEqual(gate, netlist);
  const tb = `module tb;
  ${ins.map(n => `reg [${ports[n] - 1}:0] ${n} = 0;`).join(' ')} wire [${w - 1}:0] g, n; integer i, k, known = 0, bad = 0;
  top gold(${pins('g')}); gate netlist(${pins('n')});
  task check; for (k = 0; k < ${w}; k = k + 1) if (g[k] !== 1'bx) begin known = known + 1; if (g[k] !== n[k]) bad = bad + 1; end endtask
  initial begin
    #1 check; #200;
    for (i = 0; i < 60; i = i + 1) begin
      #5 ${ins.filter(n => n !== 'clk').map(n => (n === 'rst' ? 'rst = i % 7 == 3;' : n === 'ce' ? 'ce = i % 3 != 0;' : `${n} = $random;`)).join(' ')}
      #4 check; #1 clk = 1; #4 check; #1 clk = 0;
    end
    $display("%0d wrong of %0d", bad, known); $finish;
  end
endmodule
`;
  const sources = [{ path: `top.${d.lang === 'vhdl' ? 'vhd' : 'v'}`, lang: d.lang, text: d.text }, { path: 'gate.v', lang: 'verilog', text: gate }, { path: 'tb.v', lang: 'verilog', text: tb }];
  const lib = compile([...primitiveSources(sources), ...sources]);
  const e = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...e.diags].map(x => `${x.file}:${x.line} ${x.message}`), []);
  const s = new Simulator(e);
  s.run(1e10);
  assert.deepEqual(s.log.filter(x => x.kind === 'warning' || x.kind === 'error'), []);
  return s.log.map(x => x.text).find(t => /wrong of/.test(t));
}

for (const [name, [d, xc7, s6, starts = false]] of Object.entries(KINDS)) {
  test(`${name}: the netlist as its source from time 0, no warning, on the 7-series and the Spartan-6`, { timeout: 300000 }, async () => {
    const input = front(d);
    await Promise.all(Object.entries(FAMILIES).map(async ([family, synth]) => {
      const r = await synth(input);
      assert.deepEqual(r.warnings, [], family);
      assert.deepEqual(packed(r.files['top.json']), family === '7-series' ? xc7 : s6, `${family}: the DSPs' registers`);
      const inits = Object.values(JSON.parse(r.files['top.json']).modules.top.cells).filter(c => /^FD/.test(c.type)).map(c => c.parameters.INIT);
      if (starts) assert.deepEqual([inits.length > 0, inits.filter(v => /x/.test(v))], [true, []], `${family}: the flip-flops' INIT`);
      const log = compared(d, r.files['top_yosys.v']);
      assert.match(log, /^0 wrong of [1-9]\d{2,}$/, `${family}: ${log}`);
    }));
  });
}

// The reference: synth_xilinx whole. A design whose registers a DSP can take gives its netlist byte for byte
test('the DSP step split out of synth_xilinx: the same netlist as synth_xilinx whole (stopwatch, its three DSPs; uart, none; a DSP with its register)', { timeout: 300000 }, async () => {
  const designs = ['stopwatch-fpga', 'uart-fpga'].map(n => {
    const ex = example(n);
    return flowFrontEnd(ex.design.map(({ path, lang, text }) => ({ path, lang, text })), ex.project.top, {}).input();
  });
  designs.push(front(KINDS['M, starting at and reset to 0: in the DSP'][0]));
  for (const { text, top } of designs) {
    for (const [synth, family] of [[`synth_xilinx -flatten -arch xc7 -top ${top}`, 'xc7'], [`synth_xilinx -family xc6s -ise -flatten -top ${top}`, 'xc6s']]) {
      const [whole, split] = await Promise.all([synth, dspSteps(synth, family)].map(async c =>
        asText((await run(['-q', '-p', `read_verilog -sv ${top}_syn.v; ${c}; ${outputs(top)}`], yosysFiles(top, text), () => {}))[`${top}.json`])));
      assert.ok(whole.length > 1000);
      assert.ok(split === whole, `${top} ${family}`);
    }
  }
});

test('dspSteps: up to a step of synth_xilinx or to its end; its files given to both families\' runs', async () => {
  assert.match(dspSteps('synth_xilinx -top m', 'xc7'), /^scratchpad -set xilinx_dsp\.multonly 1; synth_xilinx -top m -run :coarse; .*; xilinx_dsp -family xc7 .*; synth_xilinx -top m -run coarse:$/);
  assert.match(dspSteps('synth_xilinx -top m', 'xc6s', 'map_memory'), /; xilinx_dsp -family xc6s .*; synth_xilinx -top m -run coarse:map_memory$/);
  for (const [f, text] of Object.entries(DSP_FILES)) assert.equal(yosysFiles('m', '')[f], text);
  // (Yosys still stops on it whole: when it does not, this module may go)
  await assert.rejects(yosysNode(['-q', '-p', 'read_verilog t.v; synth_xilinx -top top'], { 't.v': KINDS['the issue\'s: P of a 32-bit product, its low bits starting at 1'][0].text }), /Yosys/);
});
