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
  return { out: r.out.filter(l => !/^(std::)?randomize\(\)/.test(l)), warnings: r.sim.log.filter(e => e.kind === 'warning').map(e => e.text) };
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
  // (foreach in a constraint, #8665: over a queue or a dynamic array, one dimension, its items checked on element 0)
  assert.deepEqual(errs(cls('constraint c { foreach (k[i]) k[i] == 0; b < 3; }')), ["error 3: foreach in a constraint runs over a queue or a dynamic array: 'k' is not one"]);
  assert.deepEqual(errs(cls('int m[$][$]; constraint c { foreach (m[i, j]) a != m[i][j]; }')), ['error 3: foreach in a constraint runs over one dimension: foreach (a[i])']);
  assert.deepEqual(errs(cls('int m[$]; constraint c { foreach (m[i]) a ** m[i] < 9; }')), ["error 3: a constraint on a random property: '**' is not supported (relations, arithmetic, logic, ?:, inside, a constant bit)"]);
  assert.deepEqual(errs(cls('int m[$]; constraint c { foreach (m[i]) a dist { 0 := 1, 1 := 2 }; }')), ['error 3: a dist is a constraint of its own, not inside if or -> (constraint c (line 3))']);
  assert.deepEqual(errs(cls('constraint c { unique { a, b }; b < 3; }')), ["error 3: 'unique' in a constraint is not supported: write each value's constraint"]);
  assert.deepEqual(errs(use('h.randomize();')), ["error 5: randomize() returns 1 or 0: use its value (if (!h.randomize()) …, assert (h.randomize())), or void'(h.randomize())"]);
  assert.deepEqual(errs(use('r = h.randomize(a);')), ['error 5: randomize(v, …) of chosen variables is not supported: randomize() randomizes the rand properties']);
  assert.deepEqual(errs(use('r = q.size() with { a < 2; };')), ["error 5: 'with { … }' follows randomize(), not q.size()"]);
  assert.deepEqual(errs(use('r = h.srandom(3);')), ['error 5: srandom(seed) is a statement: it returns nothing']);
  assert.deepEqual(errs('module tb;\n  rand bit [3:0] x;\nendmodule\n'), ["error 2: 'rand' declares a class's random property: declare it in a class, whose randomize() gives its random properties values"]);
});

test('soft constraints: met when they can be, the later over the earlier, a with block\'s hard ones over them (#8821 part 3)', () => {
  const { out, warnings } = run(`class S;
  rand bit [7:0] x;
  constraint lim { x < 10; }
  constraint pref { soft x == 3; soft x == 5; soft x == 50; }
endclass
module tb;
  S s = new;
  initial begin
    repeat (3) begin void'(s.randomize()); $display("%0d", s.x); end
    void'(s.randomize() with { x != 5; }); $display("%0d", s.x);
    void'(s.randomize() with { soft x == 7; }); $display("%0d", s.x);
  end
endmodule
`);
  assert.deepEqual(warnings, []);
  // (x == 50 cannot be met with x < 10: left out; x == 5, the later, over x == 3; x != 5: x == 3; the with block's soft, the last, first)
  assert.deepEqual(out, ['5', '5', '5', '3', '7']);
});

test('rand_mode and constraint_mode: a property kept as it is, a block left out; their values; srandom keeps them', () => {
  const { out, warnings } = run(`class M;
  rand bit [7:0] x, y;
  constraint cx { x < 4; }
  constraint cy { y > 250; }
  task free(); cx.constraint_mode(0); cy.constraint_mode(0); y.rand_mode(0); endtask
endclass
module tb;
  M m = new;
  int big;
  initial begin
    m.y = 9; m.free();
    $display("%0d %0d %0d %0d", m.x.rand_mode(), m.y.rand_mode(), m.cx.constraint_mode(), m.cy.constraint_mode());
    for (int i = 0; i < 40; i++) begin void'(m.randomize()); if (m.y != 9) $display("y moved"); if (m.x >= 4) big = 1; end
    $display("x free %0d", big);
    m.cy.constraint_mode(1); $display("held %0d", m.randomize());   // (y kept at 9 is still under cy: it cannot be met)
    m.srandom(2); m.y.rand_mode(1); m.cx.constraint_mode(1);
    void'(m.randomize()); $display("%0d %0d", m.x < 4, m.y > 250);
    m.rand_mode(0); m.x = 200; m.constraint_mode(0);
    $display("%0d %0d", m.randomize(), m.x);
  end
endmodule
`);
  assert.deepEqual(warnings, ['randomize() of class \'M\' failed at 0 ns: "constraint cy (line 4)" is never met']);
  assert.deepEqual(out, ['1 0 0 0', 'x free 1', 'held 0', '1 1', '1 200']);
});

test('pre_randomize and post_randomize: around each randomize(), the object\'s class\'s (an override, through a base handle), no post_randomize when it fails', () => {
  const { out, warnings } = run(`class B;
  rand bit [3:0] v;
  int log[$];
  constraint c { v < 8; }
  function void pre_randomize(); log.push_back(1); endfunction
  function void post_randomize(); log.push_back(v < 8 ? 2 : 9); endfunction
endclass
class D extends B;
  function void post_randomize(); log.push_back(3); endfunction
endclass
module tb;
  B b = new;
  D d = new;
  B h;
  initial begin
    void'(b.randomize());
    void'(b.randomize() with { v > 9; });
    h = d; void'(h.randomize());
    $display("%p %p", b.log, d.log);
  end
endmodule
`);
  assert.deepEqual(warnings, ["randomize() of class 'B' failed at 0 ns: v: \"constraint c (line 4)\", \"randomize() with (line 17)\" cannot all be met"]);
  assert.deepEqual(out, ['\'{1, 2, 1} \'{1, 3}']);
});

test('std::randomize(v, …) with { … }: the variables given new values, the caller\'s names read; a failure 0 and its warning', () => {
  const { out, warnings } = run(`module tb;
  int a; bit [3:0] c; int lim = 6; int ok;
  initial begin
    repeat (20) begin
      ok = std::randomize(a, c) with { a > 0; a < lim; c == a + 1; };
      if (!ok || a <= 0 || a >= 6 || c != a + 1) $display("bad %0d %0d %0d", ok, a, c);
    end
    ok = std::randomize(c) with { c > 20; };
    $display("%0d", ok);
  end
endmodule
`);
  assert.deepEqual(out, ['0']);
  assert.deepEqual(warnings, ['std::randomize() failed at 0 ns: c: "randomize() with (line 8)" cannot all be met']);
});

test('inside on an int: solved, its values from the set (#8827)', () => {
  const { out, warnings } = run(`class W;
  rand int v;
  rand int unsigned u;
  constraint c { v inside {[-3:-1], 1000000}; u inside {[32'hFFFF_FFF0:32'hFFFF_FFFF]}; }
endclass
module tb;
  W w = new;
  initial repeat (20) begin
    if (!w.randomize()) $display("failed");
    if (!(w.v inside {[-3:-1], 1000000}) || w.u < 32'hFFFF_FFF0) $display("bad %0d %0d", w.v, w.u);
  end
endmodule
`);
  assert.deepEqual(warnings, []);
  assert.deepEqual(out, []);
});

test('part 3\'s errors, each at its line', () => {
  const use = body => `class C;\n  rand bit [7:0] a; bit [7:0] k;\n  constraint c { a < 9; }\nendclass\nmodule tb; C h; int r; real f; initial begin h = new;\n  ${body}\nend endmodule\n`;
  const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);
  assert.deepEqual(errs(use('h.k.rand_mode(0);')), ["error 6: 'k' is not a random property of class 'C'"]);
  assert.deepEqual(errs(use('h.zz.constraint_mode(0);')), ["error 6: 'zz' is not a constraint of class 'C'"]);
  assert.deepEqual(errs(use('r = h.rand_mode();')), ['error 6: rand_mode() as a value is one random property\'s: h.x.rand_mode(), 1 or 0']);
  assert.deepEqual(errs(use('h.a.rand_mode();')), ['error 6: rand_mode(on) takes one argument: 0 turns it off, 1 on']);
  assert.deepEqual(errs(use('std::randomize(r);')), ["error 6: std::randomize() returns 1 or 0: use its value, or void'(std::randomize(…))"]);
  assert.deepEqual(errs(use('r = std::randomize(f);')), ["error 6: std::randomize: 'f' is not integral (bit, logic, int…)"]);
  assert.deepEqual(errs(use('r = std::randomize(r + 1);')), ['error 6: std::randomize randomizes variables: give each by its name']);
  assert.deepEqual(errs('class C;\n  rand bit [3:0] a;\n  constraint c { if (a > 2) soft a == 4; }\nendclass\nmodule tb; endmodule\n'), ["error 3: a soft constraint inside if or -> is not supported: write it at the block's top (constraint c (line 3))"]);
  assert.deepEqual(errs('class C;\n  rand bit [3:0] a;\n  function void pre_randomize(int z); endfunction\nendclass\nmodule tb; C h; int r; initial begin h = new; r = h.randomize(); end endmodule\n'), ["error 3: pre_randomize of class 'C' takes no argument and is not static"]);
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

test('#8665 foreach in a constraint and the object\'s arrays read: each element\'s items, made at each randomize()', () => {
  // (UVM's uvm_mem_mam: a region is chosen that overlaps none of in_use's; before: "'foreach' in a constraint is not
  // supported", and a constraint reading lim[0] or used[0].lo "'this' is not declared")
  const { out, warnings } = run(`class region;
  int unsigned lo, hi;
  function new(int unsigned a, int unsigned b); lo = a; hi = b; endfunction
endclass
class mam;
  rand int unsigned start; rand int unsigned len;
  region in_use[$];
  int unsigned forbid[];
  int unsigned lim[$];
  constraint valid { start <= lim[0]; len inside {[1:4]}; start + len - 1 <= lim[0]; }
  constraint no_overlap {
    foreach (in_use[i]) {
      !(start <= in_use[i].hi && start + len - 1 >= in_use[i].lo);
    }
  }
  constraint not_these { foreach (forbid[k]) if (k > 0) start != forbid[k]; }
endclass
module tb;
  mam m; int bad, ok; int unsigned x;
  int unsigned avoid[$];
  initial begin
    m = new; m.lim = {100};
    m.in_use.push_back(new(0, 40)); m.in_use.push_back(new(50, 99));
    m.forbid = new[4]; m.forbid = '{44, 41, 42, 43};      // (element 0 not forbidden: k > 0)
    repeat (50) begin
      ok = m.randomize();
      if (!ok || (m.start != 100 && (m.start < 44 || m.start + m.len - 1 > 49))) bad++;
    end
    $display("%0d", bad);
    m.in_use.push_back(new(44, 46));                      // (the array grown: 47 to 49 and 100 are left)
    repeat (20) begin ok = m.randomize(); if (!ok || !(m.start inside {47, 48, 49, 100}) || m.start + m.len - 1 > 49 && m.start != 100) bad++; end
    $display("%0d", bad);
    m.in_use.push_back(new(47, 49)); m.in_use.push_back(new(100, 100));   // (no room)
    $display("%0d %0d", m.randomize(), m.start);
    m.in_use.delete();                                     // (empty: no item)
    m.lim = {3};
    repeat (20) begin ok = m.randomize(); if (!ok || m.start > 3 || m.start inside {41, 42, 43}) bad++; end
    $display("%0d", bad);
    avoid = {1, 2, 3};
    repeat (20) begin ok = std::randomize(x) with { x < 5; foreach (avoid[j]) x != avoid[j]; }; if (!ok || !(x == 0 || x == 4)) bad++; end
    $display("%0d", bad);
  end
endmodule
`);
  assert.deepEqual(out, ['0', '0', '0 100', '0', '0']);
  assert.deepEqual(warnings, ["randomize() of class 'mam' failed at 0 ns: no values of start, len found that meet \"constraint valid (line 10)\", \"constraint no_overlap (line 13)\", \"constraint not_these (line 16)\" (200 attempts: they may conflict)"]);
});
