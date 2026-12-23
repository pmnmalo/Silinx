// Silinx HLS, a pipelined function's block protocol at a II over 1 (#10108, core/c-pipe-sched.js's freeRun): ap_idle says
// a call is taken at once, not only that none is in the pipeline; ap_start held until ap_ready is taken at the II's next
// cycle. Functions of fewer stages than their II, whose calls the co-simulation lost, and pipelines drawn from a fixed
// seed (loops, early exits, streams, functions), their results the C's, in VHDL and in Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { simulate } from '../core/compile.js';

const LANGS = ['vhdl', 'verilog'];
// (t too slow for the 10 ns clock: made a pipeline, of one stage when t is not returned)
const F = (ii, body) => `int f(short x, short k) {\n#pragma HLS PIPELINE II=${ii}\n  int t = x * k * x * k;\n  return ${body};\n}\n`;
const MAIN = 'int main() {\n  int e = 0;\n  for (int c = 0; c < 6; c++) e += f((short)(c * 7919 - 900), c);\n  return e == 1;\n}\n';

test('#10108 a pipelined function of fewer stages than its II ends at every call, with the C\'s results', () => {
  // [II, what it returns, depth, cycles]
  for (const [ii, body, depth, cycles] of [[2, 'k', 1, 0], [4, 'k', 1, 0], [6, 'k', 1, 0], [12, 't', 3, 2]]) for (const lang of LANGS) {
    const r = cosimulate(F(ii, body) + MAIN, { file: 'a.cpp', lang, top: 'f', clock: 10, maxCycles: 500 });
    assert.deepEqual([r.errors, r.pass, r.calls, r.gen.report.pipeline, r.latency.max, r.gen.diagnostics], [[], true, 6, { ii, depth }, cycles, []], `II=${ii}, ${body}, ${lang}`);
  }
});

const BENCH = `module tb;
  reg clk = 0, rst = 1, start = 0; wire done, idle, ready; wire [31:0] ret; reg [15:0] x = 0, k = 0;
  integer c, n = 0, last = 0, t = 0;
  f dut(.ap_clk(clk), .ap_rst(rst), .ap_start(start), .ap_done(done), .ap_idle(idle), .ap_ready(ready), .x(x), .k(k), .ap_return(ret));
  always #5 clk = ~clk;
  always @(posedge clk) t = t + 1;
  initial begin
    #12 rst = 0;
    // ap_start held: a call taken at each ap_ready, II cycles apart
    start = 1;
    for (c = 0; c < 4; c = c + 1) begin
      k = 10 + c; #1; while (!ready) begin @(posedge clk); #1; end
      $display("ready after %0d", c == 0 ? 0 : t - last); last = t;
      @(posedge clk); #1; $display("done %b ret %0d idle %b", done, ret, idle);
    end
    start = 0; #1;
    // a pulse whenever ap_idle is 1: each call taken
    for (c = 0; c < 3; c = c + 1) begin
      n = 0; while (!idle) begin @(posedge clk); #1 n = n + 1; end
      k = 20 + c; start = 1; #1 $display("idle after %0d, ready %b", n, ready);
      @(posedge clk); #1 start = 0; #1 $display("done %b ret %0d idle %b", done, ret, idle);
    end
    $finish;
  end
endmodule`;
test('#10108 ap_start held until ap_ready is taken every II cycles; ap_idle is 1 only when a call is taken at once, so a pulse is not lost', () => {
  for (const lang of LANGS) {
    const g = cToHdl(F(4, 'k'), { file: 'a.cpp', top: 'f', lang, clock: 10 });
    const r = simulate([{ path: `f.${lang === 'vhdl' ? 'vhd' : 'v'}`, lang, text: g.hdl }, { path: 'tb.v', lang: 'verilog', text: BENCH }], 'tb', { until: 1e6 });
    assert.deepEqual(r.errors, [], lang);
    const log = r.sim.log.map((e) => String(e.text).trim()).filter((l) => /^(ready|done|idle) /.test(l));
    assert.deepEqual(log, [
      ...[10, 11, 12, 13].flatMap((v, c) => [`ready after ${c ? 4 : 0}`, `done 1 ret ${v} idle 0`]),
      ...[20, 21, 22].flatMap((v) => ['idle after 3, ready 1', `done 1 ret ${v} idle 0`])], lang);
  }
});

/** Pipelines drawn from a seed: a loop over an array, one that breaks out, one from a stream to a stream, a function; of
 *  II 1 to 6, at a clock of 4 to 20 ns. */
function* drawn(seed, count) {
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const pick = (a) => a[rnd(a.length)], T = ['uint8_t', 'int8_t', 'uint16_t', 'int16_t', 'uint32_t', 'int32_t', 'uint64_t'];
  const ex = (d, v) => {
    if (d === 0 || rnd(6) === 0) return rnd(5) === 0 ? String(1 + rnd(200)) : pick(v);
    const a = ex(d - 1, v), b = ex(d - 1, v);
    return [`(${a} + ${b})`, `(${a} - ${b})`, `(${a} ^ ${b})`, `(${a} * ${b})`, `(${a} / ((${b} & 15) | 1))`, `((${pick(T)})(${a}))`, `(${a} > ${b} ? ${a} : ${b})`, `(${a} >> ${rnd(5)})`][rnd(8)];
  };
  for (let q = 0; q < count; q++) {
    const n = 6 + rnd(6), kind = q % 4, P = `\n#pragma HLS PIPELINE II=${1 + rnd(6)}\n`, v = ['x', 'i'], decl = [];
    for (let k = 0, m = 3 + rnd(3); k < m; k++) { decl.push(`${pick(T)} t${k} = ${ex(2, v)};`); v.push(`t${k}`); }
    const body = decl.join(' '), acc = `s = (s ^ ${pick(v)}) + ${pick(v)};`, val = '(int16_t)(k * 7919 + c * 131 - 900)';
    const [f, main] = [
      [`int32_t f(int16_t a[${n}], int32_t b[${n}]) { int32_t s = 1; for (int i = 0; i < ${n}; i++) {${P}int16_t x = a[i]; ${body} b[i] = ${ex(1, v)}; ${acc} } return s; }`,
        `int16_t a[${n}]; int32_t b[${n}]; for (int c = 0; c < 2; c++) { for (int k = 0; k < ${n}; k++) a[k] = ${val}; f(a, b); }`],
      [`int32_t f(int16_t a[${n}], int32_t lim) { int32_t s = 1; for (int i = 0; i < ${n}; i++) {${P}int16_t x = a[i]; ${body} if (${pick(v)} > lim) break; ${acc} } return s; }`,
        `int16_t a[${n}]; for (int c = 0; c < 4; c++) { for (int k = 0; k < ${n}; k++) a[k] = ${val}; f(a, c * c * c * 300); }`],
      [`#include "hls_stream.h"\nvoid f(hls::stream<int16_t>& p, hls::stream<int32_t>& q) { int32_t s = 1; for (int i = 0; i < ${n}; i++) {${P}int16_t x = p.read(); ${body} ${acc} q.write(s ^ ${pick(v)}); } }`,
        `hls::stream<int16_t> p; hls::stream<int32_t> q; for (int c = 0; c < 2; c++) { for (int k = 0; k < ${n}; k++) p.write(${val}); f(p, q); for (int k = 0; k < ${n}; k++) q.read(); }`],
      [`int32_t f(int16_t x, int16_t i) {${P}${body} return ${ex(1, v)}; }`, 'for (int c = 0; c < 9; c++) f((int16_t)(c * 7919 - 900), c);'],
    ][kind];
    yield { src: `#include <stdint.h>\n${f}\nint main() { ${main} return 0; }\n`, clock: pick([4, 6, 10, 20]) };
  }
}
test('#10108 48 pipelines drawn from a fixed seed: every call ends, with the C\'s results', () => {
  let short = 0;
  for (const { src, clock } of drawn(2613, 48)) for (const lang of LANGS) {
    const r = cosimulate(src, { file: 'a.cpp', lang, top: 'f', clock, maxCycles: 5000 });
    assert.deepEqual([r.errors, r.pass], [[], true], `${lang}, ${clock} ns\n${src}`);
    // (no warning but a II it could not keep)
    assert.deepEqual(r.gen.diagnostics.filter((d) => !/^#pragma HLS PIPELINE II=\d: II=\d+ made \(a dependence/.test(d.message)), [], src);
    const p = r.gen.report.pipeline;
    if (p && p.depth + 1 < p.ii) short++;
  }
  assert.equal(short, 6);   // (three functions whose calls were lost among them, in both languages)
});
