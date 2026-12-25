// A bit of a bus connected to a module's inout is two copies in the simulation, one each way (#4360): they run when a driver of the bus
// changes, its resolved value the same or not (#10880); the whole net beside it, one signal, the reference.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

const Z = "module pad(input i, t, output o, inout io);\nassign io = t ? 1'bz : i;\nassign o = io;\nendmodule\n";

test('#10880 a bit of a bus on a module\'s inout keeps its value when the bus passes from one driver to another at the same value', () => {
  for (const [decl, bit] of [['wire [1:0] y', 'y[0]'], ['wire y', 'y']]) {
    const text = `${Z}module tb;\nreg a, en, x, xz; ${decl}; wire q;\nassign ${bit} = xz ? 1'bz : x;\npad u (a, en, q, ${bit});\ninitial begin
  a = 1; x = 1; en = 1; xz = 0; #10 $display("%b%b", ${bit}, q); en = 0; xz = 1; #10 $display("%b%b", ${bit}, q); en = 1; xz = 0; #10 $display("%b%b", ${bit}, q);
  a = 0; x = 0; #10 en = 0; xz = 1; #10 $display("%b%b", ${bit}, q); en = 1; #10 $display("%b%b", ${bit}, q); $finish; end\nendmodule`;
    const sim = new Simulator(elaborate(compile([{ path: 't.v', lang: 'verilog', text }]), 'tb'), {});
    sim.run(1e9);
    assert.deepEqual(sim.log.map(l => l.text).filter(l => /^[01xz]{2}$/.test(l)), ['11', '11', '11', '00', 'zz'], bit);
    assert.deepEqual(sim.log.filter(l => l.kind === 'warning' || l.kind === 'error'), []);
  }
});
