// Verilog conformance: SystemVerilog's randomization in test benches (#8821, #8664 phase 4; IEEE 1800-2017 18): a
// class's rand and randc properties, its constraint blocks (relations, inside, ->, if / else, dist, solve … before, a
// constant bit), obj.randomize() and obj.randomize() with { … } (the caller's variables read), randomize() in a method,
// a derived class's constraints over its base's of the same name, obj.srandom(seed), void'(…). The reference is the
// standard's meaning checked on many draws (every constraint holds, randc's values each once per cycle, a dist's
// shares), the same run replayed, and a failed randomize(): 0, the properties as they were, a warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { hdlCheck } from '../core/hdl-check.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (randomization is loaded with the classes, as the app's compiles await them)

// a test bench's printed lines and its warnings, Check Syntax's diagnostics (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return { out: r.out.filter(l => !/^randomize\(\)/.test(l)), warnings: r.sim.log.filter(e => e.kind === 'warning').map(e => e.text) };
}
const nums = line => line.split(' ').map(Number);

const PACKET = `class Packet;
  rand bit [7:0] addr;
  rand bit [3:0] len;
  randc bit [1:0] kind;
  rand int signed delta;
  bit [7:0] base = 8'h40;
  constraint c_addr { addr >= base; addr < base + 16; addr[0] == 0; }
  constraint c_len { len inside {[2:5], 9}; kind == 3 -> len == 9; }
  constraint c_delta { delta > -4; delta < 4; if (len > 4) delta >= 0; else delta <= 0; }
endclass
`;

test('randomize(): every constraint holds on each draw, randc each value once per cycle; the same run replays', () => {
  const tb = `${PACKET}module tb;
  Packet p = new;
  initial repeat (40) begin
    if (!p.randomize()) $display("failed");
    $display("%0d %0d %0d %0d", p.addr, p.len, p.kind, p.delta);
  end
endmodule
`;
  const { out, warnings } = run(tb);
  assert.deepEqual(warnings, []);
  assert.equal(out.length, 40);
  const rows = out.map(nums);
  for (const [addr, len, kind, delta] of rows) {
    assert.ok(addr >= 0x40 && addr < 0x50 && addr % 2 === 0, `addr ${addr}`);
    assert.ok([2, 3, 4, 5, 9].includes(len), `len ${len}`);
    if (kind === 3) assert.equal(len, 9);
    assert.ok(delta > -4 && delta < 4 && (len > 4 ? delta >= 0 : delta <= 0), `delta ${delta} len ${len}`);
  }
  for (let c = 0; c < 10; c++) assert.deepEqual(rows.slice(c * 4, c * 4 + 4).map(r => r[2]).sort(), [0, 1, 2, 3], `randc cycle ${c}`);
  assert.ok(new Set(rows.map(r => r[0])).size > 4, 'addr varies');
  assert.deepEqual(run(tb).out, out, 'replayed');
});

test('randomize() with { … }: the object\'s names first, then the caller\'s; a non-random property read as it is now', () => {
  const { out, warnings } = run(`${PACKET}module tb;
  Packet p = new;
  int lim = 4;
  initial begin
    repeat (10) begin
      void'(p.randomize() with { len == lim; addr > base + 9; });
      $display("%0d %0d", p.len, p.addr);
    end
    p.base = 8'h80;
    void'(p.randomize());
    $display("base %0d", p.addr >= 8'h80 && p.addr < 8'h90);
  end
endmodule
`);
  assert.deepEqual(warnings, []);
  for (const [len, addr] of out.slice(0, 10).map(nums)) { assert.equal(len, 4); assert.ok(addr > 0x49 && addr < 0x50 && addr % 2 === 0, `addr ${addr}`); }
  assert.deepEqual(out.slice(10), ['base 1']);
});

test('a failed randomize(): 0, the properties as they were, a warning naming the conflict', () => {
  const { out, warnings } = run(`${PACKET}module tb;
  Packet p = new;
  int ok;
  initial begin
    ok = p.randomize();
    $display("%0d %0d", p.len, p.addr);
    ok = p.randomize() with { len == 7; };
    $display("%0d %0d %0d", ok, p.len, p.addr);
  end
endmodule
`);
  const [len, addr] = nums(out[0]);
  assert.deepEqual(out[1], `0 ${len} ${addr}`);
  assert.deepEqual(warnings, ["randomize() of class 'Packet' failed at 0 ns: no values of len, kind, delta found that meet \"constraint c_len (line 8)\", \"constraint c_delta (line 9)\", \"randomize() with (line 17)\" (200 attempts: they may conflict)"]);
});

test('dist: the values\' shares by weight; solve … before; := and :/', () => {
  const { out, warnings } = run(`class D;
  rand bit [1:0] m;
  rand bit [3:0] v;
  constraint c { m dist { 0 := 1, [1:2] :/ 2, 3 := 5 }; }
  constraint s { m == 0 -> v == 0; solve m before v; }
endclass
module tb;
  D d = new;
  int n[4];
  initial begin
    for (int i = 0; i < 4; i++) n[i] = 0;   // (an int's 0 at the start is #8824's)
    repeat (2000) begin void'(d.randomize()); n[d.m]++; if (d.m == 0 && d.v != 0) $display("bad"); end
    $display("%0d %0d %0d %0d", n[0], n[1], n[2], n[3]);
  end
endmodule
`);
  assert.deepEqual(warnings, []);
  assert.equal(out.length, 1, out.join('|'));
  // (weights 1, 1, 1, 5 of 8: 250, 250, 250, 1250 expected; within 5 standard deviations)
  const [a, b, c, e] = nums(out[0]);
  for (const [got, p] of [[a, 1 / 8], [b, 1 / 8], [c, 1 / 8], [e, 5 / 8]]) assert.ok(Math.abs(got - 2000 * p) < 5 * Math.sqrt(2000 * p * (1 - p)), `${got} of 2000 at ${p}`);
});

test('in a method: randomize() and srandom(seed), its object\'s; a derived class\'s constraint over its base\'s of the same name', () => {
  const { out, warnings } = run(`class B;
  rand bit [7:0] x;
  constraint c { x < 10; }
  function int pick(); return randomize() with { x != 3; }; endfunction
  task seed(int s); srandom(s); endtask
endclass
class S extends B;
  constraint c { x >= 200; }
endclass
module tb;
  B b = new;
  S s = new;
  B h;
  int first[3];
  initial begin
    b.seed(7);
    for (int i = 0; i < 3; i++) begin void'(b.pick()); first[i] = b.x; end
    b.seed(7);
    for (int i = 0; i < 3; i++) begin void'(b.pick()); $display("again %0d", first[i] == b.x); end
    h = s;
    repeat (5) begin void'(h.randomize()); $display("s %0d", h.x >= 200); end
  end
endmodule
`);
  assert.deepEqual(warnings, []);
  assert.deepEqual(out, ['again 1', 'again 1', 'again 1', 's 1', 's 1', 's 1', 's 1', 's 1']);
});

test('the errors, each at its line', () => {
  const cls = body => `class C;\n  rand bit [7:0] a; rand bit [3:0] b; bit [7:0] k;\n  ${body}\nendclass\nmodule tb; C h; int r; initial begin h = new; r = h.randomize(); end endmodule\n`;
  const use = body => `class C;\n  rand bit [7:0] a;\nendclass\nmodule tb; C h; int r; int q[$]; initial begin h = new;\n  ${body}\nend endmodule\n`;
  const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);
  assert.deepEqual(errs(cls('constraint c { a < zz; }')), ["error 3: 'zz' is not declared"]);
  assert.deepEqual(errs(cls('rand real x;')), ["error 3: rand property 'x' of class 'C': only an integral one (bit, logic, int…) is randomized"]);
  assert.deepEqual(errs(cls('randc bit [19:0] w;')), ["error 3: randc property 'w' of class 'C': at most 16 bits (20)"]);
  assert.deepEqual(errs(cls('constraint c { a ** 2 < 9; }')), ["error 3: a constraint on a random property: '**' is not supported (relations, arithmetic, logic, ?:, inside, a constant bit)"]);
  assert.deepEqual(errs(cls('constraint c { if (b > 2) a dist { 0 := 1, 1 := 2 }; }')), ['error 3: a dist is a constraint of its own, not inside if or -> (constraint c (line 3))']);
  assert.deepEqual(errs(cls('constraint c { solve k before a; }')), ["error 3: solve … before names random properties: 'k' is not one"]);
  assert.deepEqual(errs(cls('constraint c { a < 4; } constraint c { b < 2; }')), ["error 3: constraint 'c' is declared twice in class 'C'"]);
  assert.deepEqual(errs(cls('constraint c { foreach (k[i]) k[i] == 0; b < 3; }')), ["error 3: 'foreach' in a constraint is not supported: write each value's constraint"]);
  assert.deepEqual(errs(use('h.randomize();')), ["error 5: randomize() returns 1 or 0: use its value (if (!h.randomize()) …, assert (h.randomize())), or void'(h.randomize())"]);
  assert.deepEqual(errs(use('r = h.randomize(a);')), ['error 5: randomize(v, …) of chosen variables is not supported: randomize() randomizes the rand properties']);
  assert.deepEqual(errs(use('r = q.size() with { a < 2; };')), ["error 5: 'with { … }' follows randomize(), not q.size()"]);
  assert.deepEqual(errs(use('r = h.srandom(3);')), ['error 5: srandom(seed) is a statement: it returns nothing']);
  assert.deepEqual(errs('module tb;\n  rand bit [3:0] x;\nendmodule\n'), ["error 2: 'rand' declares a class's random property: declare it in a class, whose randomize() gives its random properties values"]);
});

test('#8823 a syntax error in a class: its message at its line, the class read on', () => {
  assert.deepEqual(diags({ 't.sv': 'class C;\n  int x = ;\n  int y;\nendclass\nmodule tb; endmodule\n' }).map(d => `${d.line}: ${d.message}`), ["2: unexpected ';' in expression"]);
});

test('a null handle\'s randomize(): an error when it runs; synthesis refuses randomize(); Check Syntax warns of a .v file', () => {
  assert.deepEqual(sim({ 't.sv': 'class C; rand bit a; endclass\nmodule tb; C h; int r; initial r = h.randomize(); endmodule\n' }, 'tb', { allowErrors: true }).out, ['null handle: its randomize() called (in tb/initial_2)']);
  const text = "class C; rand bit [3:0] v; endclass module q(input clk, output reg [3:0] y); C c; always @(posedge clk) begin c = new; if (c.randomize()) y <= c.v; end endmodule";
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /SystemVerilog's class 'C' cannot be synthesized: it belongs to a test bench/);
  const tb = 'class C; rand bit [3:0] v; constraint k { v < 3; } endclass module tb; C c; initial begin c = new; void\'(c.randomize()); $display("%0d", c.v); end endmodule';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }).diags, []);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => d.message), [
    "SystemVerilog construct 'class' in a Verilog file: rename it .sv", "SystemVerilog construct 'bit' in a Verilog file: rename it .sv",
    "SystemVerilog construct 'constraint' in a Verilog file: rename it .sv", "SystemVerilog construct 'cast t'(e)' in a Verilog file: rename it .sv"]);
});
