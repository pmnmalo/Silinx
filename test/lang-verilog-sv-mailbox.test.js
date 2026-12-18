// Verilog conformance: SystemVerilog's mailbox and semaphore in test benches (#8814, #8664 phase 3; IEEE 1800-2017 15.3,
// 15.4): a bounded mailbox's put waiting while it is full, get and peek waiting while it is empty, the try_ methods and
// num; an untyped mailbox's messages of any type; a semaphore's keys taken and given back in turn; handles passed to
// tasks; and each error at its line. The reference: the times and order the standard gives for a producer and a
// consumer, computed by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { hdlCheck } from '../core/hdl-check.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (mailboxes are loaded with the classes, as the app's compiles await them)

// a SystemVerilog test bench's printed lines, its warnings (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('a bounded mailbox: put waits while it is full, get while it is empty; num, try_get, in order', () => {
  assert.deepEqual(run(`module tb;
  mailbox #(int) mb = new(2);
  int got;
  initial for (int i = 1; i <= 4; i++) begin mb.put(i * 10); $display("put %0d at %0t (%0d)", i * 10, $time, mb.num()); end
  initial begin
    #5;
    repeat (4) begin mb.get(got); $display("got %0d at %0t", got, $time); #1; end
    $display("try %0d, got %0d", mb.try_get(got), got);
  end
endmodule
`), ['put 10 at 0 (1)', 'put 20 at 0 (2)', 'got 10 at 5', 'put 30 at 5 (2)', 'got 20 at 6', 'put 40 at 6 (2)', 'got 30 at 7',
    'got 40 at 8', 'try 0, got 40']);
});

test('a get that waits for a put of a later time; peek leaves the message; try_put on a full mailbox', () => {
  assert.deepEqual(run(`module tb;
  mailbox #(string) mb = new(1);
  string s, p;
  initial begin
    mb.get(s);
    $display("%s at %0t", s, $time);
  end
  initial begin
    #3 mb.put("first");
    #1 mb.put("second");
    mb.peek(p);
    $display("peek %s, %0d left, try_put %0d, try_peek %0d", p, mb.num(), mb.try_put("third"), mb.try_peek(s));
  end
endmodule
`), ['first at 3', 'peek second, 1 left, try_put 0, try_peek 1']);
});

test('an untyped mailbox: messages of any type, each got as it was put; a handle passed to a task', () => {
  assert.deepEqual(run(`module tb;
  mailbox box = new;
  string s; int n; logic [7:0] b;
  task automatic send(mailbox m);
    m.put("hello"); m.put(42); m.put(8'hA5);
  endtask
  initial begin
    send(box);
    box.get(s); box.get(n); box.get(b);
    $display("%s %0d %h %0d", s, n, b, box.num());
  end
endmodule
`), ['hello 42 a5 0']);
});

test('a semaphore: get waits for its keys, put gives them back, try_get takes them if they are there', () => {
  assert.deepEqual(run(`module tb;
  semaphore key = new(1);
  semaphore two = new;
  initial fork
    begin key.get(); $display("A in at %0t", $time); #3 key.put(); end
    begin #1 key.get(); $display("B in at %0t", $time); key.put(); end
    begin #2 $display("C try %0d at %0t", key.try_get(), $time); end
    begin two.get(2); $display("two at %0t", $time); end
    begin #4 two.put(); #1 two.put(); end
  join
endmodule
`), ['A in at 0', 'C try 0 at 2', 'B in at 3', 'two at 5']);
});

test('the errors: a task in an expression, an unknown method, arguments, parameters, new, mixed and mistyped messages', () => {
  const D = 'mailbox #(int) mb = new; mailbox any = new; semaphore k = new(1); int x; string st;';
  const errs = body => diags({ 't.sv': `module tb;\n  ${D}\n  ${body}\nendmodule\n` }).map(d => `${d.severity} ${d.line}: ${d.message}`);
  assert.deepEqual(errs('initial x = mb.get(x);'), ["error 3: mailbox's get is a task (it may wait): call it as a statement"]);
  assert.deepEqual(errs('initial mb.send(1);'), ["error 3: mailbox has no method 'send'"]);
  // (#8861: a name of Object.prototype is no method either, not a crash)
  assert.deepEqual(errs('initial mb.constructor(1);'), ["error 3: mailbox has no method 'constructor'"]);
  assert.deepEqual(errs('initial k.toString();'), ["error 3: semaphore has no method 'toString'"]);
  assert.deepEqual(errs('initial mb.put();'), ["error 3: mailbox's put takes one argument"]);
  assert.deepEqual(errs('initial k.get(1, 2);'), ["error 3: semaphore's get takes at most one argument"]);
  assert.deepEqual(errs('mailbox m2 = new(1, 2);'), ['error 3: new of a mailbox takes at most one argument: its bound']);
  assert.deepEqual(errs('semaphore #(int) s2;'), ["error 3: semaphore has no parameters: #(…) gives a mailbox its messages' type"]);
  assert.deepEqual(errs('mailbox #(int, int) m2;'), ["error 3: mailbox #(T) takes one type, its messages'"]);
  assert.deepEqual(errs('mailbox c; initial c = new mb;'), ['error 3: a mailbox is not copied by new']);
  assert.deepEqual(errs('initial any = mb;'), ["error 3: a handle of class 'mailbox#(int)' assigned to one of class 'mailbox'"]);
  assert.deepEqual(errs('initial mb.get(st);'), ["error 3: mailbox#(int)'s messages are int: get takes a variable of that type"]);
  assert.deepEqual(errs('initial mb.put(st);'), ["error 3: mailbox#(int)'s messages are int: put is given a string"]);
  assert.deepEqual(errs('initial mb.put("a");'), []);
});

test('the errors when it runs: a null mailbox, a negative bound', () => {
  assert.deepEqual(sim({ 't.sv': 'module tb; mailbox m; int v; initial m.get(v); endmodule\n' }, 'tb', { allowErrors: true }).out, ['null handle: its get called (in tb/initial_1)']);
  assert.deepEqual(sim({ 't.sv': 'module tb; mailbox m = new(-1); endmodule\n' }, 'tb', { allowErrors: true }).out, ["a mailbox's bound is 0 (none) or more, not -1 (in tb/m_init)"]);
});

test('mailbox in a Verilog file: Check Syntax names it SystemVerilog, and its new a class\'s', () => {
  const tb = 'module tb; mailbox m = new; initial $display("%0d", m.num()); endmodule';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }).diags, []);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity}: ${d.message}`),
    ["warning: SystemVerilog construct 'mailbox' in a Verilog file: rename it .sv",
      "warning: SystemVerilog construct 'class' in a Verilog file: rename it .sv"]);   // (its new: a class's constructor)
});

test('mailbox and semaphore as Verilog names (a port, a wire, a reg): read as names, not types', () => {
  for (const text of ['module m(input mailbox, output y); assign y = mailbox; endmodule',
    'module m(input a, output y); wire semaphore; assign semaphore = a; assign y = semaphore; endmodule',
    'module m(input a, output reg y); reg mailbox; always @(*) begin mailbox = a; y = mailbox; end endmodule'])
    assert.deepEqual(hdlCheck({ path: 'm.v', sources: [{ path: 'm.v', text }] }).diags.map(d => d.message), [], text);
});
