// Silinx - SystemVerilog for Accellera's UVM library (#8665 part 2j): real'(e) casts, associative arrays keyed by
// int unsigned (and other signed or unsigned types), a for loop's variable of any type (for (int unsigned i = 0; …)),
// its steps separated by commas (i++, n--), and C::m[k] = v, a class's static array's element written, at a block's
// start; Check Syntax's warnings in a .v file. The references: the values worked out by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { hdlCheck } from '../core/hdl-check.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (classes are loaded with the interfaces' flattening, as the app's compiles await it)

// a SystemVerilog test bench's printed lines, no warnings nor diagnostics
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}
const vdiags = text => hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text }] }).diags.map(d => `${d.severity} ${d.line}: ${d.message}`);

test('#8665 real\'(e): an integral value as a real, a real as it is', () => {
  assert.deepEqual(run(`module tb;
  int s; longint big; real r; realtime t;
  initial begin
    s = 3; r = real'(s) / 2; $display("%0.1f", r);        // (not 3 / 2, 1)
    s = -7; r = real'(s) / 2; $display("%0.1f", r);
    big = 64'd1 << 40; r = real'(big); $display("%0.0f", r);
    r = real'(2.5) * 2; $display("%0.1f", r);
    t = realtime'(s); $display("%0.1f", t);
    r = shortreal'(5) / 4; $display("%0.2f", r);
  end
endmodule
`), ['1.5', '-3.5', '1099511627776', '5.0', '-7.0', '1.25']);
});

test('#8665 an associative array keyed by int unsigned: its keys in unsigned order', () => {
  assert.deepEqual(run(`module tb;
  int m[int unsigned]; byte b[byte unsigned]; int unsigned k; int s[int signed];
  initial begin
    m[32'hFFFF_FFFF] = 1; m[2] = 2; m[0] = 3;
    $display("%0d %0d %0d", m.num(), m[2], m[32'hFFFF_FFFF]);
    foreach (m[i]) $display("%0d", i);
    if (m.first(k)) $display("first %0d", k);
    b[200] = 1; b[5] = 2; foreach (b[i]) $display("b %0d", i);
    s[-1] = 1; s[1] = 2; foreach (s[i]) $display("s %0d", i);
  end
endmodule
`), ['3 2 1', '0', '2', '4294967295', 'first 0', 'b 5', 'b 200', 's -1', 's 1']);
});

test('#8665 for loops: the variable of any type, steps separated by commas', () => {
  assert.deepEqual(run(`module tb;
  int s, n; byte unsigned b;
  initial begin
    for (int unsigned i = 0; i < 3; i++) s += i;
    for (byte unsigned k = 250; k != 2; k++) b = k;          // (wraps at 8 bits)
    for (longint j = 5; j > 3; j--) s += j;
    $display("%0d %0d", s, b);
    s = 0; n = 3;
    for (int i = 10; n > 0; i++, n--) s += i;
    $display("%0d %0d", s, n);
  end
endmodule
`), ['12 1', '33 0']);
});

test('#8665 C::m[k] = v at a block\'s start: a static array\'s element written, not a declaration', () => {
  // (before: "expected ':' but found ']'", C::m [k] read as a type C::m with a packed range; UVM's uvm_reg)
  assert.deepEqual(run(`module tb;
  class f;
    string n;
    static f reg_[string];
    function string get(); return n; endfunction
  endclass
  f q[$];
  initial begin
    q.push_back(new); q[0].n = "a";
    foreach (q[i]) begin
      f::reg_[q[i].get()] = q[i];
    end
    $display("%0d %s", f::reg_.num(), f::reg_["a"].n);
    begin
      f::reg_.delete(q[0].get());
    end
    $display("%0d", f::reg_.num());
  end
endmodule
`), ['1 a', '0']);
});

test('#8665 part 2j: Check Syntax\'s warnings in a .v file', () => {
  assert.deepEqual(vdiags('module tb; integer s, n; initial for (s = 0; s < 3; s = s + 1, n = n - 1) n = 1; endmodule\n'),
    ["warning 1: SystemVerilog construct 'for steps i++, j--' in a Verilog file: rename it .sv"]);
  assert.deepEqual(vdiags('module tb; integer s; real r; initial begin s = 1; r = real\'(s); $display("%f", r); end endmodule\n'),
    ["warning 1: SystemVerilog construct 'cast t'(e)' in a Verilog file: rename it .sv"]);
});
