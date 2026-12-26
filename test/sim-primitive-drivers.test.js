// A netlist's primitive on a net that something else drives too (#11193): what it drives is compared with its own last value, not with the
// net's resolved one, and a flip-flop drives its INIT from the start. The values are Icarus Verilog 13.0's for the same circuit, with a gate
// or an always block in the primitive's place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { UNISIM_SOURCE } from '../packages/silinx-hdl/src/unisim.js';

const run = (driver, steps) => {
  const text = `module h; reg k = 0, a = 0, c = 0; wire q; assign q = k; ${driver}
initial begin ${steps.map((s) => `${s} #1 $display("%b", q);`).join(' ')} end endmodule`;
  const lib = compile([UNISIM_SOURCE, { path: 'n.v', lang: 'verilog', text }]);
  const d = elaborate(lib, 'h');
  assert.deepEqual([...lib.errors, ...d.diags], []);
  const sim = new Simulator(d);
  sim.run(1e6);
  return sim.log.map((l) => l.text).join(' ');
};

test('#11193 a buffer whose output becomes what the net already shows drives it all the same', () => {
  const steps = ['k = 1; a = 1;', 'a = 0;', "a = 1'bx;", 'k = 0;', 'a = 1;', "k = 1'bx;", 'k = 1;'];
  for (const driver of ['OBUF u(.I(a), .O(q));', "LUT1 #(.INIT(2'b10)) u(.I0(a), .O(q));", 'assign q = a;']) assert.equal(run(driver, steps), '1 x x x x x 1', driver);
});

test('#11193 an output that is X from the start, on a net that starts at x', () => {
  assert.equal(run("OBUF u(.I(1'bx), .O(q));", ['', 'k = 1;']), 'x x');
  // (read back from a pin in conflict: the last buffer's first output is X)
  assert.equal(run("wire y, i; assign y = ~k; OBUFT o(.I(a), .T(1'b0), .O(y)); IBUF b(.I(y), .O(i)); OBUF u(.I(i), .O(q));", ['', 'k = 1;']), 'x x');
});

test('#11193 a flip-flop drives its INIT until its first edge', () => {
  const edge = '#1 c = 1; #1 c = 0;', steps = ['', 'k = 1;', edge, `a = 1; ${edge}`, 'k = 0;'];
  for (const [init, said] of [[0, '0 x x 1 x'], [1, 'x 1 x 1 x']]) {
    assert.equal(run(`FD #(.INIT(1'b${init})) u(.C(c), .D(a), .Q(q));`, steps), said);
    assert.equal(run(`reg r = ${init}; always @(posedge c) r <= a; assign q = r;`, steps), said);
  }
});
