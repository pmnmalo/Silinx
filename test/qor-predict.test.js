// The HLS's QoR predicted with calibrated intervals (#8027, scripts/qor-predict.mjs): its features read from the HLS's
// Verilog, its serial wrapper, the ridge regression, Kendall's tau and the conformal intervals checked on known data,
// and one design labelled by the open flow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { FEATURES, features, wrapper, label, ridge, kendall, crossValidate, score } from '../scripts/qor-predict.mjs';

const C = `int kern(int a, int b, int c) { return a * b + (c >> 2); }\n`;
const gen = (clock) => cToHdl(C, { file: 'kern.c', top: 'kern', lang: 'verilog', clock });

test('features count the operations by kind, a product by its width squared', () => {
  const hdl = `  wire [31:0] p;\n  wire [7:0] s;\n  wire q;\n  assign p = a * b;\n  assign s = x + y;\n  assign q = s == 8'd3;\n  assign s2 = c ? d : e;\n`;
  const f = features(hdl, { registerBits: 12, states: 3, latency: { max: 4 }, blocks: 2 });
  assert.deepEqual(Object.keys(f), FEATURES);
  assert.equal(f.mul, 32 * 32 / 4);
  assert.equal(f.add, 8);
  assert.equal(f.cmp, 1);
  assert.equal(f.mux, 1, 'an undeclared signal counts one bit');
  assert.deepEqual([f.regBits, f.states, f.latency, f.blocks], [12, 3, 4, 2]);
  assert.deepEqual(features('', null), Object.fromEntries(FEATURES.map((k) => [k, 0])), 'no report: zeros');
});

test('features of the HLS\'s own Verilog see its product and its shift', () => {
  const g = gen(10);
  assert.ok(g.ok);
  const f = features(g.hdl, g.report);
  assert.ok(f.mul > 0 && f.shift + f.bits > 0, JSON.stringify(f));
});

test('the wrapper shifts every input bit in from one pin and xors the outputs to one', () => {
  const w = wrapper('kern', [{ name: 'ap_clk', dir: 'in', w: 1 }, { name: 'a', dir: 'in', w: 8 }, { name: 'b', dir: 'in', w: 4 }, { name: 'y', dir: 'out', w: 3 }]);
  assert.equal(w.bits, 13);
  assert.match(w.text, /module qor_wrap \(input clk, input sin, output reg sout\)/);
  assert.match(w.text, /reg \[11:0\] sr;/);
  assert.match(w.text, /\.a\(sr\[7:0\]\), \.b\(sr\[11:8\]\), \.y\(o_y\)/);
  assert.match(wrapper('k', [{ name: 'y', dir: 'out', w: 1 }]).text, /reg \[0:0\] sr;/, 'no input: one bit');
});

test('ridge recovers a linear law and shrinks toward the mean as lambda grows', () => {
  const X = Array.from({ length: 20 }, (_, i) => [i, (i * 7) % 5]), y = X.map(([a, b]) => 3 + 2 * a - b);
  const f = ridge(X, y, 1e-9);
  assert.ok(Math.abs(f([4, 2]) - 9) < 1e-6);
  const flat = ridge(X, y, 1e9), mean = y.reduce((s, v) => s + v, 0) / y.length;
  assert.ok(Math.abs(flat([19, 0]) - mean) < 1e-3);
  assert.equal(ridge([[1, 5], [2, 5], [3, 5]], [1, 2, 3], 1e-9)([4, 5]).toFixed(6), '4.000000', 'a constant feature is ignored');
});

test('kendall: agreement, reversal, ties', () => {
  assert.equal(kendall([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(kendall([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  assert.ok(Math.abs(kendall([1, 2, 3], [1, 3, 2]) - 1 / 3) < 1e-12);
  assert.equal(kendall([1, 1, 1], [1, 2, 3]), 0, 'no order: 0');
});

test('crossValidate leaves each design out and its intervals cover at their nominal rate', () => {
  // (a known log-linear law with noise, three clocks per design: the coverage of 90 % intervals near 90 %)
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const rows = [];
  for (let d = 0; d < 60; d++) {
    const f = Object.fromEntries(FEATURES.map((k) => [k, Math.floor(rnd() * 100)]));
    for (const clock of [20, 10, 5]) rows.push({ design: `d${d}`, clock, f, luts: Math.exp(1 + 0.8 * Math.log1p(f.add) + 0.3 * Math.log1p(f.mul) + (rnd() - 0.5)) });
  }
  rows.push({ design: 'zero', clock: 10, f: rows[0].f, luts: 0 });
  const p = crossValidate(rows, 'luts', { alpha: 0.1 });
  assert.equal(p.length, 180, 'a zero label is left out');
  assert.ok(p.every((r) => r.lo <= r.pred && r.pred <= r.hi));
  const s = score(p);
  assert.ok(s.coverage >= 0.85 && s.coverage <= 0.97, `coverage ${s.coverage}`);
  assert.ok(s.mdape < s.baseline, `${s.mdape} vs ${s.baseline}`);
  assert.ok(s.tau > 0.5, `tau ${s.tau}`);
});

test('label: the open flow sizes one design, the wrapper\'s flip-flops left out', { timeout: 600_000 }, async () => {
  const g = gen(10);
  const l = await label(g.hdl, g.top, g.ports);
  assert.equal(l.why, undefined, l.why);
  assert.ok(l.luts > 0 && l.ffs >= 0 && l.mhz > 0, JSON.stringify(l));
  assert.ok(l.dsps >= 1, 'a 32-bit product uses multiplier blocks');
});
