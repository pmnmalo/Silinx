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

test('the errors: members, assignments and comparisons of handles, new', () => {
  assert.deepEqual(errorsOf('Packet c; initial begin c = new(1); c.z = 1; end'), ["16: class 'Packet' has no property 'z'"]);
  assert.deepEqual(errorsOf('Packet c; initial begin c = new(1); c.go(); end'), ["16: class 'Packet' has no method 'go'"]);
  assert.deepEqual(errorsOf('Packet c; initial c = 5;'), ["16: a handle of class 'Packet' takes a handle of its class or null, not a value"]);
  assert.deepEqual(errorsOf('Packet c; int i; initial begin c = new(1); i = c; end'), ["16: a handle of class 'Packet' is assigned to a handle of its class, not to a value"]);
  assert.deepEqual(errorsOf('int i; initial i = null;'), ['16: null is assigned to a class handle, not to a value']);
  assert.deepEqual(errorsOf('Packet c; D d; initial begin c = new(1); d = c; end'), ["16: a handle of class 'Packet' assigned to one of class 'D'"]);
  assert.deepEqual(errorsOf('Packet c, e; initial $display("%0d", c < e);'), ["16: a class handle is compared with == or != to another handle or null, not with '<'"]);
  assert.deepEqual(errorsOf('D d; initial d = new(3);'), ["16: class 'D' has no constructor: new takes no arguments"]);
  assert.deepEqual(errorsOf('int i; initial i = new;'), ['16: new(…) makes an object: assign it to a handle of its class']);
  assert.deepEqual(errorsOf('Packet c; initial begin c = new(1); c.new(2); end'), ["16: 'new' is called by 'new(…)', or as super.new(…) in a constructor, not through a handle"]);
  assert.deepEqual(errorsOf('Packet c; int i; initial begin c = new(1); i = c.show(); end'), ["16: 'show' is a procedure/task, not a function"]);
  assert.deepEqual(errorsOf('class E; int a; int a; endclass'), ["16: 'a' is declared twice in class 'E'"]);
});

test('randomization: a class\'s (#8821, lang-verilog-sv-rand.test.js); rand and constraint in a module say so', () => {
  const r = simulate([{ path: 't.sv', text: 'module tb;\n  rand bit [3:0] x;\n  constraint c { x < 4; }\nendmodule\n' }], 'tb', { until: 10 });
  assert.deepEqual(r.errors.map(e => `${e.line}: ${e.message}`), [
    "2: 'rand' declares a class's random property: declare it in a class, whose randomize() gives its random properties values",
    "3: 'constraint' is a constraint block of a class: declare it in a class, whose randomize() gives its random properties values"]);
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

const SHAPES = `virtual class Shape;
  string name;
  function new(string n); name = n; endfunction
  pure virtual function int area();
  virtual function string kind(); return "shape"; endfunction
  function void show(); $display("%s %s %0d", name, kind(), area()); endfunction
endclass
class Rect extends Shape;
  int w, h;
  function new(string n, int w0, int h0); super.new(n); w = w0; h = h0; endfunction
  virtual function int area(); return w * h; endfunction
  virtual function string kind(); return "rect"; endfunction
endclass
class Square extends Rect;
  function new(int s); super.new("sq", s, s); endfunction
  virtual function string kind(); return {"square/", super.kind()}; endfunction
endclass
`;

test('#8804 inheritance: extends, super.new, virtual methods chosen by the object\'s class, pure virtual in a virtual class, super.m() (8.13–8.21)', () => {
  assert.deepEqual(run(`${SHAPES}module tb;
  Shape s[$];
  Rect r;
  Square q;
  initial begin
    r = new("r", 2, 3);
    q = new(4);
    s.push_back(r); s.push_back(q);
    foreach (s[i]) s[i].show();
    $display("%0d %0d %0d", s[1].area(), s[0] == r, s[1] != q);
  end
endmodule
`), ['r rect 6', 'sq square/rect 16', '16 1 0']);
});

test('#8804 a base\'s handle: its own members and its methods, the virtual ones the object\'s; a property of the same name; extends B(args); a base\'s constructor run with no constructor of its own', () => {
  assert.deepEqual(run(`class A;
  int v = 1;
  function new(int k); v = k; endfunction
  function int get(); return v; endfunction
  virtual function int vget(); return v; endfunction
  function int callv(); return vget(); endfunction
endclass
class B extends A(7);
  int v = 100;
  function int get(); return v + super.v; endfunction
  virtual function int vget(); return v; endfunction
endclass
class P; int x = 1; function new(); x = 2; endfunction endclass
class Q extends P; int y = 3; endclass
module tb;
  A a; B b; P p; Q q;
  initial begin
    b = new;
    a = b;
    $display("%0d %0d %0d %0d %0d %0d", a.v, b.v, a.get(), b.get(), a.vget(), a.callv());
    q = new;
    p = q;
    $display("%0d %0d %0d %0d", q.x, p.x, q.y, p == q);
  end
endmodule
`), ['7 100 7 107 100 100', '2 2 3 1']);
});

test('#8804 $cast: a function, 1 and the handle assigned or 0; a statement, an error when the object is not of the class', () => {
  const out = sim({ 't.sv': `${SHAPES}module tb;
  Shape s[$];
  Rect r;
  Square q;
  initial begin
    r = new("r", 2, 3);
    q = new(4);
    s.push_back(r); s.push_back(q);
    $display("%0d %0d", $cast(r, s[1]), r.area());
    if (!$cast(q, s[0])) $display("s[0] is no square");
    $cast(r, null);
    $display("%0d", r == null);
    $cast(q, s[0]);
    $display("not reached");
  end
endmodule
` }, 'tb', { allowErrors: true }).out;
  assert.deepEqual(out, ['1 16', 's[0] is no square', '1', "$cast failed: an object of class 'Rect' is not a 'Square' (in tb/initial_22)"]);
});

test('#8804 inheritance\'s errors, at the class or the call', () => {
  const pre = 'class C; int x; function new(int a); x = a; endfunction endclass virtual class V; pure virtual function int f(); endclass class D extends C; function new(); super.new(1); endfunction endclass\n';
  const errs = body => simulate([{ path: 't.sv', text: `${pre}module tb;\n${body}\nendmodule\n` }], 'tb', { until: 10 }).errors.map(e => `${e.line}: ${e.message}`);
  assert.deepEqual(errs('class E extends Nope; endclass'), ["3: class 'E' extends 'Nope', which is not a class"]);
  assert.deepEqual(errs('V v; initial v = new;'), ["3: class 'V' is virtual: new makes an object of a class that extends it"]);
  assert.deepEqual(errs('class W extends V; endclass'), ["3: class 'W' does not implement pure virtual method 'f' of class 'V'"]);
  assert.deepEqual(errs('class X; pure virtual function int g(); endclass'), ["3: pure virtual method 'g' in class 'X', which is not virtual"]);
  assert.deepEqual(errs('class Y extends V; virtual function int f(); return super.f(); endfunction endclass'), ["3: pure virtual method 'f' of class 'V' has no body: called through super"]);
  assert.deepEqual(errs('class Z extends C; endclass'), ["3: missing argument 'a' in call to 'new'"]);
  assert.deepEqual(errs('C c; D d; initial begin c = new(2); d = c; end'), ["3: a handle of class 'C' assigned to one of class 'D': $cast(dst, src) converts a handle to a derived class"]);
  assert.deepEqual(errs('int i, j; initial $cast(i, j);'), ['3: $cast converts a class handle to a handle of another class here']);
  assert.deepEqual(errs('class U; endclass C c; U u; initial $cast(c, u);'), ["3: $cast of a handle of class 'U' to class 'C': neither derives from the other"]);
  assert.deepEqual(errs('C c; initial $cast(c);'), ['3: $cast takes two arguments: the destination and the source']);
  assert.deepEqual(errs('class U; endclass C c; U u; initial $display("%0d", c == u);'), ["3: handles of classes 'C' and 'U' compared"]);
});

const COUNTER = `typedef class Node;
class Counter;
  static int count = 0;
  static int made;
  local int secret = 7;
  protected int prot = 3;
  const int id;
  int v = 0;
  Node head;
  function new(int i); id = i; count++; made = count; endfunction
  static function int total(); return count; endfunction
  extern function int peek();
  extern task bump(int by);
endclass
function int Counter::peek(); return secret + prot; endfunction
task Counter::bump(int by); v += by; endtask
class Sub extends Counter;
  function new(); super.new(9); endfunction
  function int p2(); return prot * 2; endfunction
endclass
class Node; int val; Node next; endclass
`;

test('#8804 static properties and methods (C::x, C::f(), through a handle), local and protected members, const properties set by the constructor, extern methods, typedef class, new h (8.9–8.12, 8.18, 8.24, 8.27)', () => {
  assert.deepEqual(run(`${COUNTER}module tb;
  Counter a, b, c;
  Sub s;
  initial begin
    a = new(1); b = new(2);
    s = new;
    $display("%0d %0d %0d %0d", Counter::count, a.count, Counter::total(), b.made);
    Counter::count = 10;
    $display("%0d %0d %0d", s.count, a.peek(), s.p2());
    a.bump(5); a.bump(1);
    a.head = new; a.head.next = new; a.head.next.val = 4;
    c = new a;
    c.v = 100;
    $display("%0d %0d %0d %0d", a.v, c.v, c.id, c == a);
    $display("%0d %0d", c.head.next.val, c.head == a.head);
  end
endmodule
`), ['3 3 3 3', '10 10 6', '6 100 1 0', '4 1']);
});

test('#8804 a static property is one per run: a second run starts at its initial value', () => {
  const tb = `class K; static int n = 5; function new(); n++; endfunction endclass
module tb; K k; initial begin k = new; $display("%0d", K::n); end endmodule
`;
  assert.deepEqual(run(tb), ['6']);
  assert.deepEqual(run(tb), ['6']);
});

test('#8804 the errors of static, local, protected, const, extern and typedef class, at their line', () => {
  const pre = 'class C; local int sec; protected int pro; const int k = 1; int v; function new(); endfunction local function int lf(); return 1; endfunction endclass\n';
  const errs = body => simulate([{ path: 't.sv', text: `${pre}module tb;\n${body}\nendmodule\n` }], 'tb', { until: 10 }).errors.map(e => `${e.line}: ${e.message}`);
  assert.deepEqual(errs('C c; initial begin c = new; $display(c.sec); end'), ["3: property 'sec' of class 'C' is local: used only in its class"]);
  assert.deepEqual(errs('C c; initial begin c = new; $display(c.lf()); end'), ["3: method 'lf' of class 'C' is local: used only in its class"]);
  assert.deepEqual(errs('C c; initial begin c = new; $display(c.pro); end'), ["3: property 'pro' of class 'C' is protected: used only in its class and the classes that extend it"]);
  assert.deepEqual(errs('class D extends C; function int g(); return sec + pro; endfunction endclass'), ["3: property 'sec' of class 'C' is local: used only in its class"]);
  assert.deepEqual(errs('C c; initial begin c = new; c.k = 3; end'), ["3: property 'k' is const: assigned only by its declaration or its class's constructor"]);
  assert.deepEqual(errs('class E; const int q; function new(E o); o.q = 1; endfunction endclass'), ["3: property 'q' is const: assigned only by its declaration or its class's constructor"]);
  assert.deepEqual(errs('class S; static const int z = 1; endclass initial S::z = 2;'), ["3: property 'z' is const: assigned only by its declaration"]);
  assert.deepEqual(errs('class S; int v; static function int f(); return v; endfunction endclass'), ["3: static method 'f' uses property 'v': it has no object (this)"]);
  assert.deepEqual(errs('class F; static function new(); endfunction endclass'), ["3: the constructor of class 'F' is not static"]);
  assert.deepEqual(errs('class G; static virtual function int f(); return 1; endfunction endclass'), ["3: virtual method 'f' of class 'G' is not static"]);
  assert.deepEqual(errs('class H; extern function int f(); endclass'), ["3: extern method 'f' of class 'H' has no body: write function H::f(…) after the class"]);
  assert.deepEqual(errs('class I; extern function int f(int a); endclass function int I::f(); return 1; endfunction'), ["3: I::f is not as its extern prototype in class 'I' declares it"]);
  assert.deepEqual(errs('int i; C c; initial c = new i;'), ['3: new h copies the object of class handle h']);
  assert.deepEqual(errs('typedef class Q; Q q;'), ["3: class 'Q' is declared by typedef class but not defined"]);
  assert.deepEqual(sim({ 't.sv': `${pre}module tb; C c, d; initial d = new c; endmodule\n` }, 'tb', { allowErrors: true }).out, ['null handle: copied by new (in tb/initial_2)']);
});

test('#8804 parameterized classes: values and types, their defaults, one class per specialization (its statics its own), a derived class of a specialization (8.25)', () => {
  assert.deepEqual(run(`class Stack #(int DEPTH = 4, type T = int);
  T items[$];
  static int made = 0;
  function new(); made++; endfunction
  function bit push(T v); if (items.size() >= DEPTH) return 0; items.push_back(v); return 1; endfunction
  function T pop(); return items.pop_back(); endfunction
  function int room(); return DEPTH - items.size(); endfunction
endclass
class Named #(type T = string) extends Stack #(2, T);
  function T top(); return items[items.size() - 1]; endfunction
endclass
module tb;
  Stack s4;
  Stack #(2) s2;
  Stack #(2) s2b;
  Stack #(3, string) ss;
  Named nn;
  bit ok;
  initial begin
    s4 = new; s2 = new; s2b = new; ss = new; nn = new;
    ok = s2.push(1); ok = s2.push(2);
    $display("%0d %0d %0d", s4.room(), s2.push(3), s2.room());
    ok = ss.push("a"); ok = ss.push("b");
    $display("%s %0d", ss.pop(), ss.room());
    ok = nn.push("x"); ok = nn.push("y");
    $display("%s %0d %0d %0d", nn.top(), s2.made, s4.made, ss.made);
    s2b = s2;
    $display("%p %p %0d", s2, nn, s2b == s2);
  end
endmodule
`), ['4 0 0', 'b 2', 'y 2 1 1', 'Stack#2 Named#5 1']);
});

test('#8804 classes in packages: p::C, imported, C::x of an imported class, a parameterized one p::C #(…), a derived class of a specialization', () => {
  assert.deepEqual(run(`package shapes;
  class Box;
    int w = 2;
    static int made = 0;
    function new(int a); w = a; made++; endfunction
    function int twice(); return w * 2; endfunction
  endclass
  class Fifo #(type T = int, int N = 2);
    T q[$];
    function new(T first); q.push_back(first); endfunction
    function int cap(); return N; endfunction
  endclass
  class Words extends Fifo #(string, 3);
    function new(); super.new("w"); endfunction
  endclass
endpackage
module tb;
  import shapes::*;
  shapes::Box a;
  Box b;
  shapes::Fifo #(byte, 8) f;
  Words w;
  initial begin
    a = new(3); b = new(5); f = new(5); w = new;
    $display("%0d %0d %0d %0d", a.twice(), b.w, shapes::Box::made, Box::made);
    $display("%0d %0d %0d %s", f.q[0], f.cap(), w.cap(), w.q[0]);
  end
endmodule
`), ['6 5 2 2', '5 8 3 w']);
});

test('#8804 parameterized classes\' errors: specializations mixed, parameters\' number, kind, constancy and defaults, #(…) of a class with none; a package\'s class\'s method checked', () => {
  const pre = 'class P #(int N = 4, type T = int); T v; function int n(); return N; endfunction endclass class Q #(int M); endclass class R; endclass\n';
  const errs = body => simulate([{ path: 't.sv', text: `${pre}module tb;\n${body}\nendmodule\n` }], 'tb', { until: 10 }).errors.map(e => `${e.line}: ${e.message}`);
  assert.deepEqual(errs('P #(4) a; P #(2) b; initial a = b;'), ["3: a handle of class 'P#(2, int)' assigned to one of class 'P#(4, int)'"]);
  assert.deepEqual(errs('P #(4, byte) a; P b; initial a = b;'), ["3: a handle of class 'P#(4, int)' assigned to one of class 'P#(4, logic signed [7:0])'"]);
  assert.deepEqual(errs('P #(4) a; P b; initial a = b;'), []);
  assert.deepEqual(errs('P #(1, int, 3) a;'), ["3: class 'P' has 2 parameter(s), given 3"]);
  assert.deepEqual(errs('Q q;'), ["3: class 'Q' needs a value for its parameter 'M': it has no default"]);
  assert.deepEqual(errs('P #(int) a;'), ["3: parameter 'N' of class 'P' is a value: given a type"]);
  assert.deepEqual(errs('P #(4, 5) a;'), ["3: parameter 'T' of class 'P' is a type: given a value"]);
  assert.deepEqual(errs('R #(3) r;'), ["3: 'R' is not a parameterized class: #(…) gives a parameterized class's parameters"]);
  assert.deepEqual(errs('int k; P #(k) a;'), ["3: parameter 'N' of class 'P' takes a constant"]);
  assert.deepEqual(errs('class W #(int N = 1); function int f(); return nope; endfunction endclass'), ["3: 'nope' is not declared"]);
  const pkg = simulate([{ path: 't.sv', text: 'package p;\n  class C; function int f(); return nope; endfunction endclass\nendpackage\nmodule tb; import p::*; endmodule\n' }], 'tb', { until: 10 });
  assert.deepEqual(pkg.errors.map(e => `${e.line}: ${e.message}`), ["2: 'nope' is not declared"]);
});


// #8665 (Accellera's UVM writes them throughout): an argument's default value (IEEE 1800-2017 13.5.3), taken when a call
// leaves the argument out or empty, f(1, , "y"), in a function, a task, a constructor and a method; an extern
// constructor's body, function C::new(…) (8.24), and an extern method's body in a package, written after its class
test('#8665 default argument values, empty arguments, an extern constructor\'s body, extern bodies in a package', () => {
  assert.deepEqual(run(`package p;
  class C; int v; extern function new(int v = 5); extern function int g(int a = 1); endclass
  function C::new(int v = 5); this.v = v; endfunction
  function int C::g(int a = 1); return a + v; endfunction
endpackage
module tb;
  import p::*;
  function int f(int a, int b = 10, string s = "x"); $display("%s", s); return a + b; endfunction
  task automatic t(int k = 3, output int o); o = k * 2; endtask
  C h; int o;
  initial begin
    $display("%0d %0d %0d", f(1), f(1, 2), f(1, , "y"));
    t(, o); $display("%0d", o); t(4, o); $display("%0d", o);
    h = new; $display("%0d %0d", h.v, h.g()); h = new(4); $display("%0d", h.g(2));
  end
endmodule
`), ['x', 'x', 'y', '11 3 11', '6', '8', '5 6', '6']);
  // (an argument with no default, left out or empty, is missing; one too many is an error)
  const errs = body => simulate([{ path: 't.sv', text: `module tb;\n  function int f(int a, int b = 1); return a + b; endfunction\n${body}\nendmodule\n` }], 'tb', { until: 10 }).errors.map(e => `${e.line}: ${e.message}`);
  assert.deepEqual(errs('  initial $display(f());'), ["3: missing argument 'a' in call to 'f'"]);
  assert.deepEqual(errs('  initial $display(f(, 2));'), ["3: missing argument 'a' in call to 'f'"]);
  assert.deepEqual(errs('  initial $display(f(1, 2, 3));'), ["3: too many arguments in call to 'f'"]);
});

// #8665 (Accellera's UVM): end labels checked (IEEE 1800-2017 13.4, 8.3, 26.2, 23.2), chandle (6.14: a handle C gives,
// null until then; a built-in class of no methods), ref and const ref arguments (13.5.2: an inout's and an input's)
test('#8665 end labels, chandle, ref and const ref arguments', () => {
  assert.deepEqual(run(`package p;
  function chandle f(string r); return null; endfunction : f
  class C; extern function new(); endclass : C
  function C::new(); endfunction : new
endpackage : p
module tb;
  import p::*;
  function automatic void add(ref int q[$], input int v); q.push_back(v); endfunction : add
  function automatic int sum(const ref int q[$]); int s = 0; foreach (q[i]) s += q[i]; return s; endfunction
  task automatic grow(ref bit b[], input int k); b = new[k]; endtask : grow
  chandle h, hs[$]; int q[$]; bit b[]; C c;
  initial begin
    h = f("x"); hs.push_back(h); $display("%0d %0d %0d", h == null, hs.size(), hs[0] == h);
    add(q, 3); add(q, 4); grow(b, 5); c = new; $display("%0d %0d %0d", q.size(), sum(q), b.size());
  end
endmodule : tb
`), ['1 1 1', '2 7 5']);
  const errs = body => simulate([{ path: 't.sv', text: `module tb;\n${body}\nendmodule\n` }], 'tb', { until: 10 }).errors.map(e => `${e.line}: ${e.message}`);
  assert.deepEqual(errs('  function void f(); endfunction : g'), ["2: the end label 'g' is not the name 'f' it ends"]);
  assert.deepEqual(errs('  class K; endclass : L'), ["2: the end label 'L' is not the name 'K' it ends"]);
  assert.deepEqual(simulate([{ path: 't.sv', text: 'module tb; endmodule : top\n' }], 'tb', { until: 10 }).errors.map(e => `${e.line}: ${e.message}`),
    ["1: the end label 'top' is not the name 'tb' it ends"]);
  assert.deepEqual(errs('  chandle h; initial h = new;'), ['2: a chandle is made by C (a DPI function), not by new: it is null until one gives it']);
  assert.deepEqual(errs('  chandle h; initial h.x();'), ["2: chandle has no method 'x'"]);
  assert.deepEqual(errs('  chandle h; int i; initial i = h;'), ["2: a handle of class 'chandle' is assigned to a handle of its class, not to a value"]);
});

// #8665 (Accellera's UVM): a class's typedefs (IEEE 1800-2017 8.4: its scope's types, C::t outside), C #(…) in a
// parameterized class C (its template, not the specialization the name means there), T::x of a class a typedef names
test('#8665 typedefs in classes, C #(…) in C, T::x of a typedef\'s class', () => {
  assert.deepEqual(run(`package p;
  class pool #(type KEY = int, type T = int);
    typedef pool #(KEY, T) this_type; typedef T tab_t[KEY];
    tab_t tab; static this_type g;
    static function this_type get(); if (g == null) g = new; return g; endfunction
    function void add(KEY k, T v); tab[k] = v; endfunction
  endclass
  class r; typedef int q_t[$]; q_t q; endclass
  class s extends r; q_t mine; typedef r::q_t t_t; t_t t; endclass
endpackage
module tb;
  import p::*;
  typedef pool #(string, int) sp;
  sp a, b; pool #(int, byte) c; s x; r::q_t z;
  initial begin
    a = sp::get(); b = sp::get(); c = new; a.add("k", 4); c.add(1, 2);
    $display("%0d %0d %0d %0d", b.tab["k"], a == b, c.tab[1], c.tab.num());
    x = new; x.mine.push_back(1); x.t.push_back(2); z.push_back(3); $display("%0d %0d %0d", x.mine.size(), x.t[0], z[0]);
  end
endmodule
`), ['4 1 2 1', '1 2 3']);
});

// #8665 (Accellera's UVM): a method of a call's result, f().g() (IEEE 1800-2017 8.13: `uvm_error's
// uvm_get_report_object().uvm_get_report_object()), as a value and as a statement; a specialization's static member,
// C #(T)::m and C #(T)::f(…) (8.25.1), in an expression and as a statement, not a declaration's type nor an instance
test('#8665 f().g(), C #(T)::m and C #(T)::f()', () => {
  assert.deepEqual(run(`class R;
  int n = 0;
  function new(int n = 0); this.n = n; endfunction
  function R me(); return this; endfunction
  function int get(); return n; endfunction
  function void bump(); n++; endfunction
endclass
class U #(type T = int);
  static int calls = 0, count = 3;
  static function int width(); return $bits(T); endfunction
  static function void hit(); calls += $bits(T); endfunction
endclass
\`define B(S, RO=mk(5)) RO.me().get() + S
module tb;
  function automatic R mk(int n); R r = new(n); return r; endfunction
  R r = new;
  initial begin
    $display("%0d %0d %0d %0d %0d", mk(7).get(), mk(2).me().get(), \`B(10), U#(byte)::width() + U #(longint)::width(), U#(bit [3:0])::count);
    U#(byte)::hit(); U #(byte)::hit(); r.me().bump(); r.me().me().bump();
    $display("%0d %0d %0d", U#(byte)::calls, U#(int)::calls, r.n);
  end
endmodule
`), ['7 2 15 72 3', '16 0 2']);
  const errs = body => simulate([{ path: 't.sv', text: `class P; static function int f(); return 1; endfunction endclass
class U #(type T = int); static int k = 1; endclass
module tb;\n  function automatic int g(); return 3; endfunction\n  int a;\n${body}\nendmodule\n` }], 'tb', { until: 10 }).errors.map(e => `${e.line}: ${e.message}`);
  assert.deepEqual(errs('  initial a = g().h();'), ['6: h() is called on a call\'s result, which is not a class\'s object']);
  assert.deepEqual(errs('  initial g().h();'), ['6: h() is called on a call\'s result, which is not a class\'s object']);
  assert.deepEqual(errs('  initial a = U#(byte)::nope;'), ["6: 'U #(…)::nope' is not declared"]);
  assert.deepEqual(errs('  initial a = U#(byte)::nope();'), ["6: function 'U #(…)::nope' is not declared"]);
  assert.deepEqual(errs('  initial a = P#(int)::f();'), ["6: 'P' is not a parameterized class: #(…) gives a parameterized class's parameters"]);
  assert.deepEqual(errs('  initial a = R::x;'), ["6: 'R::x' is not declared"]);
});

test('#8665 a derived class sees its own parameters and its declaration\'s scope, its base\'s members and parameters', () => {
  // (a class of a package extended in a module: the derived class's type parameter, the module's localparam, the base's
  // parameter and typedef all seen; before, a derived class looked through its base's scope only)
  assert.deepEqual(run(`package pk;
  class base #(type B = int);
    B b;
    typedef B bt;
  endclass
endpackage
module tb;
  import pk::*;
  localparam int K = 7;
  class g #(type T = int) extends base #(byte);
    typedef g #(T) this_type;
    T v;
    bt c;
    function int k(); return K + $bits(B); endfunction
  endclass
  class h extends g #(int);
    function int m(); return v + k(); endfunction
  endclass
  g #(string) x; h y;
  initial begin
    x = new; x.v = "s"; x.b = 5; x.c = 6; $display("%s %0d %0d %0d", x.v, x.b, x.c, x.k());
    y = new; y.v = 3; $display("%0d", y.m());
  end
endmodule
`), ['s 5 6 15', '18']);
});

test('#8665 class items for UVM: qualifiers in any order, C #(T)::type_id::create(), C #(T)::inst.q, type parameters', () => {
  assert.deepEqual(run(`module tb;
  class c;
    virtual protected function int f(); return 1; endfunction
    protected virtual function int g(); return 2; endfunction
    local static function int h(); return 3; endfunction
    static local function int k(); return 4; endfunction
    function int all(); return f() + g() + h() + k(); endfunction
  endclass
  class registry #(type T = c);   // (a class by default: its create() makes one)
    static function T create(); T x = new; return x; endfunction
  endclass
  class obj #(type T = int);
    typedef registry #(obj #(T)) type_id;
    T v;
  endclass
  class pool #(type T = int);
    int q[$];
    static pool #(T) inst;
    static function void make(); inst = new; endfunction
  endclass
  class vis #(type S = int); S last; endclass
  class adapter #(type S = int, V = vis #(S), int N = 2, M = 3);   // (V a type parameter too, M a value)
    V v;
    function int f(S s); v = new; v.last = s; return v.last + N + M; endfunction
  endclass
  c o; obj #(int) b; int r[$]; adapter #(byte) a;
  initial begin
    o = new; $display("%0d", o.all());
    b = obj #(int)::type_id::create(); b.v = 7; $display("%0d", b.v);
    pool #(byte)::make();
    pool #(byte)::inst.q.push_back(4);
    r = pool #(byte)::inst.q;
    $display("%0d %0d %0d", r.size(), pool #(byte)::inst.q[0], pool #(byte)::inst.q.size());
    a = new; $display("%0d %0d", a.f(4), $bits(a.v.last));
  end
endmodule
`), ['10', '7', '1 4 1', '9 8']);
});

// #9107: a typedef of a class or of a parameterized class's specialization outside a package (in the compilation unit
// or in a module), and a typedef of such a typedef: bound after the class it names, as in a package (IEEE 1800-2017
// 6.18): its objects, an array of its handles, its static member (ri::n), a class that uses it
test('#9107 a typedef of a class (typedef C #(int) t;) outside a package: in the compilation unit and in a module, a typedef of it, its static member', () => {
  assert.deepEqual(run(`class r #(type T = int); T v; static int n = 7; endclass
class plain; int w = 5; endclass
typedef r#(int) ri;
typedef ri rj;
typedef plain pl;
class user; rj h; function new(); h = new; h.v = 9; endfunction endclass
module tb;
  class inner #(int W = 4); bit [W-1:0] q; endclass
  typedef inner#(8) in8;
  in8 x;
  rj arr[2];
  initial begin
    automatic user u = new;
    automatic pl p = new;
    x = new; x.q = 8'hff;
    arr[1] = new; arr[1].v = 4;
    $display("%0d %0d %0d %0d %0d %0d", u.h.v, p.w, x.q, arr[1].v, ri::n, $bits(x.q));
  end
endmodule`), ['9 5 255 4 7 8']);
});

// #9140 (Accellera's UVM, its uvm_regex_cache extends uvm_lru_cache#(string, chandle)): a built-in class's word alone is
// a type among a class's parameters, C #(string, chandle), C #(mailbox, int); with its #(…), C #(mailbox #(int))
test('#9140 a class\'s parameters: chandle, mailbox, semaphore and process as types, alone or with their #(…)', () => {
  assert.deepEqual(run(`module tb;
  class C #(type K = int, type D = int); D d[$]; K k; function int n(); return d.size(); endfunction endclass
  class R extends C #(string, chandle); endclass
  initial begin
    R r; C #(mailbox, int) m; C #(int, semaphore) s; C #(process, mailbox #(int)) p;
    r = new; m = new; s = new; p = new;
    r.d.push_back(null); r.k = "key";
    $display("%0d %s %0d %0d %0d %0d", r.n(), r.k, r.d[0] == null, m.n(), s.n(), p.k == null);
  end
endmodule
`), ['1 key 1 0 0 1']);
});
