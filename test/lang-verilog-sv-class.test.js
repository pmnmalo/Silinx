// Silinx - SystemVerilog's classes in test benches (#8804, #8664 phase 2; IEEE 1800-2017 8): a class's properties and
// methods, new, handles and null, this; handles in queues and passed to tasks; the errors at elaboration and at run
// time; synthesis's refusal; Check Syntax with no warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { hdlCheck } from '../core/hdl-check.js';
import { toVCD } from '../core/simulator.js';
import { simulate } from '../core/compile.js';
import * as V from '../core/values.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (classes are loaded with the interfaces' flattening, as the app's compiles await it)

// a SystemVerilog test bench's printed lines, its warnings (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}
const PACKET = `class Packet;
  int addr;
  logic [7:0] data = 8'h5a;
  function new(int a);
    addr = a;
  endfunction
  function int sum();
    return addr + data;
  endfunction
  task show();
    $display("addr=%0d data=%0d", addr, this.data);
  endtask
endclass
`;

test('a class: new with arguments, properties and their initial values, methods, this, handles shared, ==, != and null (8.1–8.7)', () => {
  assert.deepEqual(run(`${PACKET}module tb;
  Packet p, q;
  initial begin
    p = new(3);
    q = p;
    q.addr = 10;
    p.show();
    $display("sum=%0d %0d %0d %0d", p.sum(), p == q, p != null, q.sum);
    q = new(4);
    $display("%0d %0d %p %p", p == q, q.addr, p, q);
    q = null;
    $display("%0d %p", q == null, q);
    if (p) $display("p holds an object");
    if (!q) $display("q is null");
  end
endmodule
`), ['addr=10 data=90', 'sum=100 1 1 100', '0 4 Packet#1 Packet#2', '1 null', 'p holds an object', 'q is null']);
});

test('a linked list: a class of handles to itself, a method returning a handle, recursion, a queue of handles', () => {
  assert.deepEqual(run(`module tb;
  class Node;
    int val;
    Node next;
    function new(int v); val = v; endfunction
    function Node push(int v);
      Node n = new(v);
      n.next = this;
      return n;
    endfunction
    function int total();
      if (next == null) return val;
      return val + next.total();
    endfunction
  endclass
  Node head;
  Node q[$];
  initial begin
    head = new(1);
    head = head.push(2);
    head = head.push(3);
    $display("total=%0d first=%0d", head.total(), head.val);
    q.push_back(head);
    q.push_back(head.next);
    q[1].val = 20;
    $display("%0d %0d %0d %0d", q.size(), q[1].val, head.total(), q[0] == head);
  end
endmodule
`), ['total=6 first=3', '2 20 24 1']);
});

test('nested objects: a handle property, ++ and += on a property, an array property written by element and bit', () => {
  assert.deepEqual(run(`module tb;
  class Inner; logic [7:0] arr [0:3]; int n = 0; endclass
  class Outer;
    Inner in;
    function new(); in = new; endfunction
  endclass
  Outer o;
  initial begin
    o = new;
    o.in.n++;
    o.in.n += 5;
    o.in.arr[2] = 8'h33;
    o.in.arr[2][0] = 0;
    $display("%0d %h %p", o.in.n, o.in.arr[2], o.in);
  end
endmodule
`), ['6 32 Inner#2']);
});

test('a task method waits; handles passed to the module\'s tasks and functions; a method calls another', () => {
  assert.deepEqual(run(`class Agent;
  string name;
  int count = 0;
  function new(string n); name = n; endfunction
  task run(int k);
    repeat (k) begin #5; count++; end
    report();
  endtask
  function void report();
    $display("%s at %0t: %0d", name, $time, count);
  endfunction
  function bit same(Agent other); return this == other; endfunction
endclass
module tb;
  function automatic int get(Agent a); return a.count; endfunction
  task automatic bump(Agent a, int by); a.count += by; endtask
  Agent a, b;
  initial begin
    a = new("ag");
    b = new("bg");
    a.run(3);
    bump(a, 4);
    $display("%0d %0d %0d %0d", get(a), a.same(a), a.same(b), b.same(a));
  end
endmodule
`), ['ag at 15: 3', '7 1 0 0']);
});

test('a null handle\'s property: an error when it runs, at its process', () => {
  const r = sim({ 't.sv': `${PACKET}module tb;
  Packet p;
  initial begin
    $display("before");
    p.addr = 1;
  end
endmodule
` }, 'tb', { allowErrors: true });
  assert.deepEqual(r.out, ['before', "null handle: its property 'addr' written (in tb/initial_16)"]);
});

// a test bench's elaboration errors
const errorsOf = body => simulate([{ path: 't.sv', text: `${PACKET}class D; int y; endclass\nmodule tb;\n${body}\nendmodule\n` }], 'tb', { until: 10 }).errors.map(e => `${e.line}: ${e.message}`);

test('the errors: members, assignments and comparisons of handles, new, the parts not supported yet', () => {
  assert.deepEqual(errorsOf('Packet c; initial begin c = new(1); c.z = 1; end'), ["16: class 'Packet' has no property 'z'"]);
  assert.deepEqual(errorsOf('Packet c; initial begin c = new(1); c.go(); end'), ["16: class 'Packet' has no method 'go'"]);
  assert.deepEqual(errorsOf('Packet c; initial c = 5;'), ["16: a handle of class 'Packet' takes a handle of its class or null, not a value"]);
  assert.deepEqual(errorsOf('Packet c; int i; initial begin c = new(1); i = c; end'), ["16: a handle of class 'Packet' is assigned to a handle of its class, not to a value"]);
  assert.deepEqual(errorsOf('int i; initial i = null;'), ['16: null is assigned to a class handle, not to a value']);
  assert.deepEqual(errorsOf('Packet c; D d; initial begin c = new(1); d = c; end'), ["16: a handle of class 'Packet' assigned to one of class 'D'"]);
  assert.deepEqual(errorsOf('Packet c, e; initial $display("%0d", c < e);'), ["16: a class handle is compared with == or != to another handle or null, not with '<'"]);
  assert.deepEqual(errorsOf('D d; initial d = new(3);'), ["16: class 'D' has no constructor: new takes no arguments"]);
  assert.deepEqual(errorsOf('int i; initial i = new;'), ['16: new(…) makes an object: assign it to a handle of its class']);
  assert.deepEqual(errorsOf('Packet c; initial begin c = new(1); c.new(2); end'), ["16: 'new' is called by 'new(…)', not through a handle"]);
  assert.deepEqual(errorsOf('Packet c; int i; initial begin c = new(1); i = c.show(); end'), ["16: 'c.show' is a procedure/task, not a function"]);
  assert.deepEqual(errorsOf('class E; int a; int a; endclass'), ["16: 'a' is declared twice in class 'E'"]);
  assert.deepEqual(errorsOf('class F extends D; endclass'), ["16: class 'F' extends 'D': inheritance is not supported yet (#8804)"]);
  assert.deepEqual(errorsOf('virtual class G; endclass'), ["16: virtual class 'G': not supported yet (#8804)"]);
  assert.deepEqual(errorsOf('class H; static int n; endclass'), ["16: 'static' property 'n': not supported yet (#8804)"]);
  assert.deepEqual(errorsOf('class K; local function void f(); endfunction endclass'), ["16: 'local' method 'f': not supported yet (#8804)"]);
});

test('randomization and constraints in a class: refused as in a module (#8664 phase 4)', () => {
  const r = simulate([{ path: 't.sv', text: 'class R;\n  rand bit [3:0] x;\n  constraint c { x < 4; }\nendclass\nmodule tb; endmodule\n' }], 'tb', { until: 10 });
  assert.deepEqual(r.errors.map(e => `${e.line}: ${e.message.split(',')[0]}`), ["2: 'rand': randomization", "3: 'constraint': a constraint (randomization)"]);
});

test('synthesis refuses a class; Check Syntax reads a test bench of classes, and warns of one in a .v file', () => {
  const text = "class C; logic [7:0] v = 8'h12; endclass module q(input clk, output reg [7:0] y); C c; always @(posedge clk) begin c = new; y <= c.v; end endmodule";
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /SystemVerilog's class 'C' cannot be synthesized: it belongs to a test bench/);
  const tb = `${PACKET}module tb; Packet p; initial begin p = new(2); $display("%0d", p.sum()); end endmodule`;
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }), { diags: [], info: ['Elaborating module <tb>: 1 signal, 1 process.'] });
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity}: ${d.message}`), [
    "warning: SystemVerilog construct 'class' in a Verilog file: rename it .sv", "warning: SystemVerilog construct 'int' in a Verilog file: rename it .sv",
    "warning: SystemVerilog construct 'logic' in a Verilog file: rename it .sv",
    "warning: SystemVerilog construct 'return' in a Verilog file: rename it .sv",
  ]);
});

test('a handle in the waves: its object as text, class and number, or null; and in the VCD as a string', () => {
  const r = sim({ 't.sv': `${PACKET}module tb; Packet p; initial begin #1 p = new(1); #1 p = new(2); p.addr = 5; #1 p = null; end endmodule` });
  const g = r.design.signals.find(x => x.name === 'p');
  assert.equal(g.t.kind, 'class');
  assert.deepEqual(g.wave.t.map((t, i) => `${t / 1000}: ${V.svText(g.wave.v[i], g.t)}`), ['0: null', '1: Packet#1', '2: Packet#2', '3: null']);
  const vcd = toVCD(r.design, r.sim);
  assert.match(vcd, /\$var string 1 (\S+) p \$end/);
  const id = vcd.match(/\$var string 1 (\S+) p \$end/)[1];
  assert.deepEqual(vcd.split('\n').filter(l => l.endsWith(` ${id}`) && l.startsWith('s')), ['snull ' + id, 'sPacket#1 ' + id, 'sPacket#2 ' + id, 'snull ' + id]);
});
