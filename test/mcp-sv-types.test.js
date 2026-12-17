// The MCP server's simulate runs a SystemVerilog test bench with strings and queues (#8782): its printed lines in the
// result, no warning, the same function as the interface's Simulate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const TB = `module tb;
  integer errors = 0;
  string name = "counter", line;
  initial begin
    line = $sformatf("%s: %0d errors", name, errors);
    if (errors == 0) line = {line, " (passed)"};
    $display("%s %0d", line.toupper(), line.len());
  end
endmodule
`;

const QTB = `module tb;
  int q[$] = {3, 1, 2};
  int d[];
  initial begin
    q.push_back(4); d = new[q.size()];
    foreach (q[i]) d[i] = q[i] * 10;
    $display("%0d %0d %0d", q.pop_front(), d[$], d.size());
  end
endmodule
`;

const MTB = `module tb;
  int got[$] = {7, 120, 30, 250};
  int late[$];
  initial begin
    late = got.find_index with (item > 100);
    got.sort();
    $display("%0d %0d %0d %0d", late.size(), late[0], got.sum() / got.size(), got[$]);
  end
endmodule
`;

const ATB = `module tb;
  int count[string];
  initial begin
    count["add"] = 2; count["sub"] = 1; count["add"] += 1;
    foreach (count[op]) $display("%s %0d", op, count[op]);
    $display("%0d %0d", count.num(), count.exists("mul"));
  end
endmodule
`;

const CTB = `class Packet;
  int addr;
  function new(int a); addr = a; endfunction
  function int twice(); return 2 * addr; endfunction
endclass
module tb;
  Packet p, q;
  initial begin
    p = new(21);
    #1 q = p;
    q.addr = 5;
    $display("%0d %0d %p", p.twice(), p == q, q);
    #1 q = null;
  end
endmodule
`;

const ITB = `virtual class Shape;
  pure virtual function int area();
endclass
class Rect extends Shape;
  int w, h;
  function new(int a, int b); w = a; h = b; endfunction
  virtual function int area(); return w * h; endfunction
endclass
class Square extends Rect;
  function new(int s); super.new(s, s); endfunction
endclass
module tb;
  Shape s[$];
  Square q;
  Rect r;
  initial begin
    r = new(2, 3); q = new(4);
    s.push_back(r); s.push_back(q);
    foreach (s[i]) $display("%0d %0d", s[i].area(), $cast(q, s[i]));
  end
endmodule
`;

const STB = `class Id;
  static int next = 1;
  local int mine;
  function new(); mine = next; next++; endfunction
  function int get(); return mine; endfunction
  static function int issued(); return next - 1; endfunction
endclass
module tb;
  Id a, b;
  initial begin
    a = new; b = new;
    $display("%0d %0d %0d", a.get(), b.get(), Id::issued());
  end
endmodule
`;

const PKG = `package bins;
  class Bin #(type T = int, int N = 2);
    T items[$];
    function bit add(T v); if (items.size() >= N) return 0; items.push_back(v); return 1; endfunction
  endclass
endpackage
`;
const PTB = `module tb;
  import bins::*;
  Bin #(string, 1) b;
  bit ok;
  initial begin
    b = new;
    ok = b.add("a");
    $display("%0d %0d %s", ok, b.add("b"), b.items[0]);
  end
endmodule
`;

const ETB = `module tb;
  event done;
  initial begin #3 ->> done; end
  initial begin
    wait (done.triggered);
    $display("done at %0t", $time);
  end
endmodule
`;

const BTB = `module tb;
  mailbox #(int) mb = new(1);
  semaphore key = new(1);
  int got;
  initial for (int i = 1; i <= 3; i++) mb.put(i);
  initial repeat (3) begin #2 mb.get(got); key.get(); $display("got %0d at %0t", got, $time); key.put(); end
endmodule
`;

const GTB = `module tb;
  logic clk = 0, rst;
  logic [3:0] q;
  always #5 clk = ~clk;
  always_ff @(posedge clk) q <= rst ? 4'd0 : q + 1;
  check c (.clk(clk), .rst(rst), .q(q));
endmodule
program check (input logic clk, output logic rst, input logic [3:0] q);
  initial begin
    rst = 1; @(posedge clk); rst = 0;
    repeat (3) @(posedge clk);
    $display("q %0d", q);
  end
endprogram
`;

const RTB = `class Pkt;
  rand bit [3:0] len;
  constraint c { len inside {[2:5]}; }
endclass
module tb;
  Pkt p = new;
  int ok;
  initial begin
    repeat (4) begin ok = p.randomize() with { len != 3; }; $display("%0d %0d", ok, p.len >= 2 && p.len <= 5 && p.len != 3); end
    ok = p.randomize() with { len > 7; };
    $display("%0d", ok);
  end
endmodule
`;

const KTB = `class Cfg;
  rand bit [3:0] n;
  int calls;
  constraint c { soft n == 6; }
  function void post_randomize(); calls++; endfunction
endclass
module tb;
  Cfg k = new;
  int a;
  initial begin
    k.calls = 0;
    void'(k.randomize()); $display("%0d", k.n);
    k.n.rand_mode(0); k.n = 2; void'(k.randomize()); $display("%0d %0d", k.n, k.calls);
    if (std::randomize(a) with { a inside {[40:41]}; }) $display("%0d", a >= 40 && a <= 41);
  end
endmodule
`;

before(async () => {
  tmp = await scratchEnv('silinx-mcp-sv-types-');
  await ok('new_project', { name: 's' });
  await ok('write_file', { project: 's', path: 'sim/tb.sv', text: TB });
  await ok('set_top', { project: 's', sim_top: 'tb' });
  await ok('new_project', { name: 'q' });
  await ok('write_file', { project: 'q', path: 'sim/tb.sv', text: QTB });
  await ok('set_top', { project: 'q', sim_top: 'tb' });
  await ok('new_project', { name: 'm' });
  await ok('write_file', { project: 'm', path: 'sim/tb.sv', text: MTB });
  await ok('set_top', { project: 'm', sim_top: 'tb' });
  await ok('new_project', { name: 'a' });
  await ok('write_file', { project: 'a', path: 'sim/tb.sv', text: ATB });
  await ok('set_top', { project: 'a', sim_top: 'tb' });
  await ok('new_project', { name: 'c' });
  await ok('write_file', { project: 'c', path: 'sim/tb.sv', text: CTB });
  await ok('set_top', { project: 'c', sim_top: 'tb' });
  await ok('new_project', { name: 'i' });
  await ok('write_file', { project: 'i', path: 'sim/tb.sv', text: ITB });
  await ok('set_top', { project: 'i', sim_top: 'tb' });
  await ok('new_project', { name: 'st' });
  await ok('write_file', { project: 'st', path: 'sim/tb.sv', text: STB });
  await ok('set_top', { project: 'st', sim_top: 'tb' });
  await ok('new_project', { name: 'pc' });
  await ok('write_file', { project: 'pc', path: 'sim/bins.sv', text: PKG });
  await ok('write_file', { project: 'pc', path: 'sim/tb.sv', text: PTB });
  await ok('set_top', { project: 'pc', sim_top: 'tb' });
  await ok('new_project', { name: 'ev' });
  await ok('write_file', { project: 'ev', path: 'sim/tb.sv', text: ETB });
  await ok('set_top', { project: 'ev', sim_top: 'tb' });
  await ok('new_project', { name: 'box' });
  await ok('write_file', { project: 'box', path: 'sim/tb.sv', text: BTB });
  await ok('set_top', { project: 'box', sim_top: 'tb' });
  await ok('new_project', { name: 'prog' });
  await ok('write_file', { project: 'prog', path: 'sim/tb.sv', text: GTB });
  await ok('set_top', { project: 'prog', sim_top: 'tb' });
  await ok('new_project', { name: 'rnd' });
  await ok('write_file', { project: 'rnd', path: 'sim/tb.sv', text: RTB });
  await ok('set_top', { project: 'rnd', sim_top: 'tb' });
  await ok('new_project', { name: 'rmode' });
  await ok('write_file', { project: 'rmode', path: 'sim/tb.sv', text: KTB });
  await ok('set_top', { project: 'rmode', sim_top: 'tb' });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("simulate prints a test bench's strings, with no warning", async () => {
  const r = await ok('simulate', { project: 's', time_ns: 10, signals: ['errors'] });
  assert.deepEqual(r.data.log.map(l => `${l.kind} ${l.line}: ${l.text}`), ['print 4: COUNTER: 0 ERRORS (PASSED) 26']);
  assert.deepEqual(r.data.warnings, []);
  assert.equal(r.text.split('\n')[0], '[0.000 ns] COUNTER: 0 ERRORS (PASSED) 26');
});

test("simulate runs a test bench's queues and dynamic arrays, with no warning", async () => {
  const r = await ok('simulate', { project: 'q', time_ns: 10 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 3 40 4']);
  assert.deepEqual(r.data.warnings, []);
});

test("simulate runs a test bench's associative arrays, their keys in order, with no warning", async () => {
  const r = await ok('simulate', { project: 'a', time_ns: 10 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: add 3', 'print: sub 1', 'print: 2 0']);
  assert.deepEqual(r.data.warnings, []);
});

test("simulate runs a test bench's array methods (find_index with, sort, sum), with no warning", async () => {
  const r = await ok('simulate', { project: 'm', time_ns: 10 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 2 1 101 250']);
  assert.deepEqual(r.data.warnings, []);
});

test("simulate returns a string's, a queue's and an associative array's changes as text (#8782)", async () => {
  const r = await ok('simulate', { project: 'q', time_ns: 10, signals: ['q', 'd'] });
  assert.deepEqual(r.data.signals.q, { width: null, final: "'{1, 2, 4}", changes: [[0, "'{1, 2, 4}"]], totalChanges: 1 });
  assert.deepEqual(r.data.signals.d, { width: null, final: "'{30, 10, 20, 40}", changes: [[0, "'{30, 10, 20, 40}"]], totalChanges: 1 });
  const a = await ok('simulate', { project: 'a', time_ns: 10, signals: ['count'] });
  assert.deepEqual(a.data.signals.count, { width: null, final: `'{"add":3, "sub":1}`, changes: [[0, `'{"add":3, "sub":1}`]], totalChanges: 1 });
});

test("simulate runs a test bench's classes: new, methods, a handle's changes as text, with no warning (#8804)", async () => {
  const r = await ok('simulate', { project: 'c', time_ns: 10, signals: ['p', 'q'] });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 10 1 Packet#1']);
  assert.deepEqual(r.data.warnings, []);
  assert.deepEqual(r.data.signals.p, { width: null, final: 'Packet#1', changes: [[0, 'Packet#1']], totalChanges: 1 });
  assert.deepEqual(r.data.signals.q, { width: null, final: 'null', changes: [[0, 'null'], [1, 'Packet#1'], [2, 'null']], totalChanges: 3 });
});

test("simulate runs a test bench's derived classes: virtual methods chosen by the object, $cast, with no warning (#8804)", async () => {
  const r = await ok('simulate', { project: 'i', time_ns: 10 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 6 0', 'print: 16 1']);
  assert.deepEqual(r.data.warnings, []);
});

test("simulate runs a class's static members and local ones, with no warning; its error names a local one used outside (#8804)", async () => {
  const r = await ok('simulate', { project: 'st', time_ns: 10 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 1 2 2']);
  assert.deepEqual(r.data.warnings, []);
  await ok('write_file', { project: 'st', path: 'sim/tb.sv', text: STB.replace('a.get()', 'a.mine') });
  const c = await call('simulate', { project: 'st', time_ns: 10 });
  assert.equal(c.text, ['ERROR:HDLCompiler - "sim/tb.sv" Line 12: property \'mine\' of class \'Id\' is local: used only in its class',
    'The simulation of <tb> did not start: 1 error(s) (check_syntax with simulation).'].join('\n'));
  await ok('write_file', { project: 'st', path: 'sim/tb.sv', text: STB });
});

test("simulate runs a parameterized class of a package, with no warning (#8804)", async () => {
  const r = await ok('simulate', { project: 'pc', time_ns: 10 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 1 0 a']);
  assert.deepEqual(r.data.warnings, []);
});

test("simulate runs a test bench's events: ->> and wait (e.triggered), with no warning (#8814)", async () => {
  const r = await ok('simulate', { project: 'ev', time_ns: 10 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: done at 3']);
  assert.deepEqual(r.data.warnings, []);
});

test("simulate runs a test bench's mailbox and semaphore: a bounded put waits for the get, with no warning (#8814)", async () => {
  const r = await ok('simulate', { project: 'box', time_ns: 20 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: got 1 at 2', 'print: got 2 at 4', 'print: got 3 at 6']);
  assert.deepEqual(r.data.warnings, []);
});

test("simulate runs a test bench's program block: it reads the design after its edge, and the run ends with it (#8814)", async () => {
  const r = await ok('simulate', { project: 'prog', time_ns: 1000 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: q 3', 'note: simulation finished (its program blocks ended) at 35 ns']);
  assert.deepEqual(r.data.warnings, []);
});

test("simulate randomizes a test bench's class: its constraints and a with block met, a failed randomize() 0 and its warning (#8821)", async () => {
  const r = await ok('simulate', { project: 'rnd', time_ns: 10 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 1 1', 'print: 1 1', 'print: 1 1', 'print: 1 1',
    "warning: randomize() of class 'Pkt' failed at 0 ns: len: \"constraint c (line 3)\", \"randomize() with (line 10)\" cannot all be met", 'print: 0']);
  assert.deepEqual(r.data.warnings, []);
});

test("simulate runs soft constraints, rand_mode, post_randomize and std::randomize (#8821)", async () => {
  const r = await ok('simulate', { project: 'rmode', time_ns: 10 });
  assert.deepEqual(r.data.log.map(l => `${l.kind}: ${l.text}`), ['print: 6', 'print: 2 2', 'print: 1']);
  assert.deepEqual(r.data.warnings, []);
});
