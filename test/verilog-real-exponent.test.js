// A Verilog real number with an exponent and no decimal point, 1e3 (#12170; IEEE 1364-2005, 3.5.2): it was refused, "expected ';' but
// found 'e3'". The values are Icarus Verilog's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';

const sourcesOf = (body, path = 't.v') => [{ path, lang: 'verilog', text: `\`timescale 1ns/1ps\nmodule t;\n${body}\nendmodule\n` }];
const errorsOf = body => hdlCheck({ path: 't.v', sources: sourcesOf(body), lint: false }).diags.map(d => `${d.line}: ${d.message}`);
const said = body => {
  assert.deepEqual(errorsOf(body), []);
  const r = simulate(sourcesOf(body), 't', { until: 1e9 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(d => d.message), []);
  return r.sim.log.map(l => l.text.trim());
};

test('#12170 a real with an exponent, with a point and without', () => {
  const forms = { '1e3': 1000, '1E3': 1000, '1E-3': 0.001, '2E+2': 200, '1_0e3': 10000, '1.5e3': 1500, '3.0e-2': 0.03, '1e0_2': 100, '1.5e0_2': 150, '0e5': 0, '-4e2': -400, '1.25': 1.25 };
  for (const [f, v] of Object.entries(forms)) assert.deepEqual(said(`real r; initial begin r = ${f}; $display("%g", r); end`), [`${v}`], f);
});

test('#12170 in a delay, a parameter and an expression', () => {
  assert.deepEqual(said('initial begin #1e1 $display("%0t", $time); #2.5e1 $display("%0t", $time); #(5E-1 * 2) $display("%0t", $time); end'), ['10000', '35000', '36000']);
  assert.deepEqual(said('parameter F = 50e6, real T = 1e9 / F; parameter integer N = 1e3; localparam P = 2e1; initial begin $display("%g %g %0d %g", F, T, N, P); #T $display("%0t", $time); end'.replace('real T', 'T')), ['5e+07 20 1000 20', '20000']);
});

test('#12170 what is not one stays as it was: an error, a hexadecimal digit, a keyword after a number', () => {
  for (const f of ['1e', '1e+', '1e-x', '1 e3', '1e 3', '1.e3', '.5e3', '1e3.5', '1e3e2', '1e3ns']) assert.notDeepEqual(errorsOf(`real r; initial r = ${f};`), [], f);
  assert.ok(simulate(sourcesOf('real r; initial r = 1e3ns;', 't.sv'), 't', { until: 1 }).errors.length, 'no time literal, SystemVerilog\'s too');
  assert.deepEqual(errorsOf('real r; initial r = 1e;'), ["3: expected ';' but found 'e'"]);
  assert.deepEqual(said('reg [15:0] q; initial begin q = 16\'h1e3; $display("%h", q); q = 12\'h 2E1; $display("%h", q); if (q == 0) q = 1; else q = 2; $display("%0d", q); end'), ['01e3', '02e1', '2']);
});
