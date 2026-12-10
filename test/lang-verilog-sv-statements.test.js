// Verilog conformance: SystemVerilog's statements and operators of #8034's first phase (IEEE 1800-2017), read by the
// parser, elaborated, simulated and synthesized: unique, unique0 and priority if and case (12.4.2, 12.5.3: their
// violations deferred warnings, their case a full and / or parallel one in synthesis), the set membership operator
// inside (11.4.13), case … inside (12.5.4) and foreach (12.7.3). The references: the values the standard gives,
// Yosys's own reading of the source where it reads the construct (unique, priority), and the equivalence with the same
// design in Verilog-2001 proved by Verify (core/verify.js) where it does not (inside, foreach).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { diffSynth, frontEnd } from './diff-synth.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { verifyEquivalence } from '../core/verify.js';
import { toVerilog } from '../core/synth-verilog.js';
import { hdlCheck } from '../core/hdl-check.js';
import { primitiveSources } from '../core/unisim.js';

// a SystemVerilog source's simulation: its lines printed (warnings among them), its warnings "time line: text"
function run(text) {
  const r = sim({ 't.sv': text });
  const warnings = r.sim.log.filter(e => e.kind === 'warning').map(e => `${e.time / 1000} ${e.line}: ${e.text}`);
  return { out: r.out.filter(l => !/violation/.test(l)), warnings };
}

test('unique, unique0 and priority case: the first item matching taken, the violations warned at the end of the time step', () => {
  const r = run(`module tb;
  logic [2:0] a; logic [3:0] y, z, w;
  always_comb
    unique case (a)
      3'd0, 3'd1: y = 1;
      3'd1: y = 2;
      3'd2: y = 3;
    endcase
  always_comb
    unique0 case (a)
      3'd0, 3'd1: z = 1;
      3'd1: z = 2;
      3'd2: z = 3;
    endcase
  always_comb
    priority casez (a)
      3'b1??: w = 4;
      3'b?1?: w = 5;
    endcase
  initial begin
    a = 0; #1 $display("%0d %0d %0d", y, z, w);
    a = 1; #1 $display("%0d %0d %0d", y, z, w);
    a = 6; #1 $display("%0d %0d %0d", y, z, w);
    a = 3; #1 $display("%0d %0d %0d", y, z, w);
    $finish;
  end
endmodule`);
  // (time 0: a is x as the processes start, set in the same time step: its violations dropped, the processes run again)
  assert.deepEqual(r.out, ['1 1 x', '1 1 x', '1 1 4', '1 1 5']);
  assert.deepEqual(r.warnings, [
    '0 16: priority casez violation: no case item matches',
    '1 4: unique case violation: more than one case item matches',
    '1 10: unique0 case violation: more than one case item matches',
    '1 16: priority casez violation: no case item matches',
    '2 4: unique case violation: no case item matches',
    '3 4: unique case violation: no case item matches',
  ]);
});

test('a unique case with a default: no item matching is no violation; two matching still is', () => {
  const r = run(`module tb;
  logic [1:0] a; logic [3:0] y;
  always_comb unique case (a) 2'd0: y = 1; 2'd0, 2'd1: y = 2; default: y = 7; endcase
  initial begin a = 3; #1 $display("%0d", y); a = 0; #1 $display("%0d", y); end
endmodule`);
  assert.deepEqual(r.out, ['7', '1']);
  assert.deepEqual(r.warnings, ['1 3: unique case violation: more than one case item matches']);
});

test('a violation of a glitch is not reported: the process run again in the same time step drops it', () => {
  // (a = 1 at once, b <= 1 in the next delta: the case sees a 1 and b 0 first, then both 1)
  const r = run(`module tb;
  logic a = 0, b = 0; logic [1:0] y;
  always_comb unique case (1'b1) a: y = 1; b: y = 2; default: y = 0; endcase
  initial begin #1 a = 1; b <= 1; #1 $display("%0d", y); a = 0; #1 $display("%0d", y); end
endmodule`);
  assert.deepEqual(r.out, ['1', '2']);
  assert.deepEqual(r.warnings, ['1 3: unique case violation: more than one case item matches']);
});

test('unique, unique0 and priority if: every condition evaluated, the first true one taken, an else counted', () => {
  const r = run(`module tb;
  int s;
  initial begin
    s = 18;
    priority if (s == 1) $display("one"); else if (s == 2) $display("two");
    unique0 if (s > 1) $display("a"); else if (s > 2) $display("b");
    unique if (s > 1) $display("c"); else if (s > 2) $display("d"); else $display("e");
    unique if (s == 1) $display("f"); else $display("g");
    unique0 if (s == 1) $display("h");
    priority if (s > 10) $display("i"); else if (s > 2) $display("j");
    if (s == 1) $display("k"); else unique if (s == 2) $display("l");
  end
endmodule`);
  assert.deepEqual(r.out, ['a', 'c', 'g', 'i']);
  assert.deepEqual(r.warnings, [
    '0 5: priority if violation: no condition is true',
    '0 6: unique0 if violation: more than one condition is true',
    '0 7: unique if violation: more than one condition is true',
    '0 11: unique if violation: no condition is true',
  ]);
});

test('unique, unique0, priority and inside stay names when no if, case or set follows (a Verilog-2001 design\'s signals)', () => {
  const r = run(`module tb;
  reg unique, priority; wire unique0 = 1'b1; wire [1:0] inside = 2'b10;
  initial begin unique = 1; priority = unique0; #1 $display("%b %b %b", unique, priority, inside < 3 ? inside : 2'b00); end
endmodule`);
  assert.deepEqual(r.out, ['1 1 10']);
  assert.deepEqual(r.warnings, []);
});

test('inside: values by ==, the x, z and ? bits of a literal not compared, ranges, x when no item matches and one is x', () => {
  const r = run(`module tb;
  int n; logic [2:0] a; logic [7:0] b;
  initial begin
    n = 0;
    for (int k = 0; k < 8; k++) if (k[2:0] inside {1, [3:4], 3'b11?}) n++;
    $display("%0d", n);
    $display("%b %b %b", 3'd5 inside {3'b1?1}, 3'd4 inside {3'b1?1}, 3'd4 inside {3'b1x0});
    a = 3'b1x0;
    $display("%b %b %b", a inside {3'd4}, a inside {3'b1?0}, a inside {3'd4, 3'd2});
    b = 200;
    $display("%b %b %b", b inside {[8'd100:8'd200]}, b inside {[8'd201:8'd255], 8'd7}, !(b inside {1, 2}));
    $display("%b", 4'd3 + 1 inside {4});
  end
endmodule`);
  assert.deepEqual(r.out, ['5', '1 0 1', 'x 1 x', '1 0 1', '1']);
  assert.deepEqual(r.warnings, []);
});

test('case … inside: ranges and sets, its default, the first item matching; a unique one says case', () => {
  const r = run(`module tb;
  int s;
  initial begin
    for (s = 0; s < 25; s += 6)
      case (s) inside [0:5]: $display("%0d low", s); [6:12], 18: $display("%0d mid", s); default: $display("%0d hi", s); endcase
    s = 3;
    unique case (s) inside [0:5]: $display("a"); [3:4]: $display("b"); endcase
    priority case (s) inside [10:20]: $display("c"); endcase
    case (s) inside default: $display("only default"); endcase
  end
endmodule`);
  assert.deepEqual(r.out, ['0 low', '6 mid', '12 mid', '18 mid', '24 hi', 'a', 'only default']);
  assert.deepEqual(r.warnings, ['0 7: unique case violation: more than one case item matches', '0 8: priority case violation: no case item matches']);
});

test('foreach: unpacked and packed dimensions, from each one\'s $left to its $right, a dimension skipped', () => {
  const r = run(`module tb;
  logic [7:0] m [0:3]; logic [3:0][1:0] p; logic [0:2] u; int s;
  initial begin
    foreach (m[i]) m[i] = i * 3;
    s = 0; foreach (m[i]) s += m[i]; $display("%0d", s);
    p = 8'b11100100;
    foreach (p[i, j]) $write("%0d%0d=%b ", i, j, p[i][j]); $display("");
    foreach (p[, j]) $write("%0d ", j); $display("");
    u = 3'b100; foreach (u[k]) $write("%0d:%b ", k, u[k]); $display("");
    foreach (m[i]) begin : named if (i == 2) $display("m[2] = %0d", m[i]); end
  end
endmodule`);
  assert.deepEqual(r.out, ['18', '31=1 30=1 21=1 20=0 11=0 10=1 01=0 00=0 ', '1 0 ', '0:1 1:0 2:0 ', 'm[2] = 6']);
  assert.deepEqual(r.warnings, []);
});

test('the errors: a foreach with no loop variables in brackets, a case … inside item not closed', () => {
  const d1 = diags('module tb; logic [3:0] v; initial foreach (v) v = 0; endmodule\n', 'tb', { lang: 'verilog' });
  assert.deepEqual(d1.filter(d => d.severity === 'error').map(d => `${d.line}: ${d.message}`), ["1: expected '[' but found ')'"]);
  const d2 = diags('module tb; int s; initial case (s) inside [0:5: s = 1; endcase endmodule\n', 'tb', { lang: 'verilog' });
  assert.deepEqual(d2.filter(d => d.severity === 'error').map(d => `${d.line}: ${d.message}`), ["1: expected ']' but found ':'", "1: unexpected 'endcase' in module body"]);
});

// a design with every construct, synthesizable: an FSM in a unique case with a priority if, inside, case … inside, foreach
const DESIGN = `module sv1(input clk, input logic [2:0] a, input logic [7:0] d, output logic [3:0] y, output logic z, output logic [7:0] r,
    output logic [1:0] st, output logic [1:0] c);
  typedef enum logic [1:0] { S0, S1, S2, S3 } st_t;
  st_t s = S0;
  logic [3:0] cnt;
  always_comb
    unique case (a)
      3'd0, 3'd1: y = 4'd1;
      3'd2: y = 4'd3;
      3'd3, 3'd4: y = 4'd5;
      default: y = 4'd9;
    endcase
  assign z = a inside {3'd1, [3'd3:3'd5], 3'b11?};
  always_comb
    case (d) inside [8'd0:8'd9]: c = 0; [8'd10:8'd99], 8'd200: c = 1; default: c = 2; endcase
  always_comb begin
    cnt = 0;
    foreach (d[i]) if (d[i]) cnt++;
    r = 0;
    foreach (r[i]) r[i] = d[7 - i];
  end
  always_ff @(posedge clk)
    unique case (s)
      S0: s <= a[0] ? S1 : S0;
      S1: s <= S2;
      S2: priority if (a == 3'd7) s <= S0; else if (a[1]) s <= S3; else s <= S2;
      S3: s <= S0;
    endcase
  assign st = s ^ cnt[1:0];
endmodule`;
// the same in Verilog-2001
const REFERENCE = `module sv1_ref(input clk, input [2:0] a, input [7:0] d, output reg [3:0] y, output z, output reg [7:0] r,
    output [1:0] st, output reg [1:0] c);
  reg [1:0] s = 2'd0;
  reg [3:0] cnt;
  integer i;
  always @* case (a) 3'd0, 3'd1: y = 4'd1; 3'd2: y = 4'd3; 3'd3, 3'd4: y = 4'd5; default: y = 4'd9; endcase
  assign z = a == 3'd1 || (a >= 3'd3 && a <= 3'd5) || a[2:1] == 2'b11;
  always @* if (d <= 8'd9) c = 0; else if ((d >= 8'd10 && d <= 8'd99) || d == 8'd200) c = 1; else c = 2;
  always @* begin
    cnt = 0;
    for (i = 7; i >= 0; i = i - 1) if (d[i]) cnt = cnt + 1;
    for (i = 7; i >= 0; i = i - 1) r[i] = d[7 - i];
  end
  always @(posedge clk)
    case (s)
      2'd0: s <= a[0] ? 2'd1 : 2'd0;
      2'd1: s <= 2'd2;
      2'd2: if (a == 3'd7) s <= 2'd0; else if (a[1]) s <= 2'd3; else s <= 2'd2;
      2'd3: s <= 2'd0;
    endcase
  assign st = s ^ cnt[1:0];
endmodule`;
const SRC = [{ path: 'sv1.sv', lang: 'verilog', text: DESIGN }];

test('the constructs through Silinx\'s synthesis: its netlist simulated as the design is; Check Syntax with no warnings', { timeout: 120000 }, async () => {
  const r = await diffSynth({ name: 'sv-statements', sources: SRC, top: 'sv1', sim: { cycles: 80 } });
  assert.equal(r.status, 'pass', `${r.stage || ''} ${r.reason || ''}`);
  assert.deepEqual(r.warnings, []);
  const sources = [...primitiveSources(SRC), ...SRC];
  assert.deepEqual(hdlCheck({ path: 'sv1.sv', sources }), { diags: [], info: ['Elaborating module <sv1>: 10 signals, 6 processes.'] });
});

test('unique, unique0 and priority case synthesized with their attributes: full_case and / or parallel_case', () => {
  const text = `module q(input [1:0] a, output logic [1:0] x, y, z, w);
  always_comb unique case (a) 0: x = 1; 1: x = 2; 2: x = 3; endcase
  always_comb unique0 case (a) 0: y = 1; 1: y = 2; default: y = 0; endcase
  always_comb priority casez (a) 2'b1?: z = 1; 2'b?1: z = 2; default: z = 0; endcase
  always_comb case (a) 0: w = 1; default: w = 0; endcase
endmodule`;
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  const { text: v } = toVerilog(design);
  assert.deepEqual(v.split('\n').filter(l => /\bcasez?\b/.test(l)).map(l => l.trim().replace(/(casez?) \(.*\)$/, '$1 (…)')), [
    '(* full_case, parallel_case *) case (…)',
    '(* parallel_case *) case (…)',
    '(* full_case *) casez (…)',
    'case (…)',
  ]);
});

test('unique case and priority if as Yosys reads them: the netlist of its own front end simulated as Silinx simulates the design', { timeout: 120000 }, async () => {
  // (Yosys's read_verilog -sv reads unique and priority, not inside nor foreach)
  const text = DESIGN.replace(/\n  assign z = [^\n]*/, '\n  assign z = a[0];').replace(/\n  always_comb\n    case \(d\) inside[^\n]*/, '\n  assign c = d[1:0];')
    .replace(/foreach \(d\[i\]\)/, 'for (int i = 7; i >= 0; i--)').replace(/foreach \(r\[i\]\)/, 'for (int i = 7; i >= 0; i--)');
  const r = await diffSynth({ name: 'sv-statements-yosys', from: 'source', sources: [{ path: 'sv1.sv', lang: 'verilog', text }], top: 'sv1', sim: { cycles: 80 } });
  assert.equal(r.status, 'pass', `${r.stage || ''} ${r.reason || ''}`);
});

test('the design is equivalent to the same in Verilog-2001 (Verify: proved)', { timeout: 120000 }, async () => {
  const r = await verifyEquivalence([...SRC, { path: 'sv1_ref.v', lang: 'verilog', text: REFERENCE }], { top: 'sv1', reference: 'sv1_ref', run: yosysNode });
  assert.equal(r.status, 'proved', JSON.stringify({ status: r.status, errors: r.errors }));
  assert.deepEqual(r.warnings, []);
});
