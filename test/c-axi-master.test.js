// Silinx HLS: #pragma HLS INTERFACE m_axi (#1893), Vitis HLS's AXI4 master: a pointer or an array argument a memory read
// and written over the bus, its address a register of the AXI4-Lite slave (offset=slave), a port (offset=direct) or 0
// (offset=off); the module waiting (ap_ce) while an access is not done. Each design co-simulated through a model of the
// buses in VHDL and in Verilog, its warnings asserted; the corpus designs' ports as Vitis HLS 2025.2's (vitis.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { addDirectives } from '../core/c-pragma.js';
import { busWidth, wordBytes, masterPorts } from '../core/c-axi-master.js';
import { comparePorts } from '../scripts/hls-vitis.mjs';
import { sourceDir } from '../scripts/fetch-design-corpus.mjs';
import { unitOf } from './hls-corpus/lib.mjs';

const LANGS = ['vhdl', 'verilog'];
const big = (k, v) => (typeof v === 'bigint' ? `${v}` : v);
const msgs = (gen) => gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`);
const AUTO = (line, ii, mem, n) => `${line} warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=${ii} made (the memory '${mem}' has one port, accessed ${n} times an iteration); #pragma HLS PIPELINE off in it turns that off`;

function cosim(src, warnings, top, opts = {}) {
  // (the buses' model a beat a cycle, and its handshakes now and then late, #2613)
  for (const lang of LANGS) for (const busDelays of [false, true]) {
    const r = cosimulate(src, { file: 'a.cpp', lang, top, busDelays, ...opts });
    assert.deepEqual(r.errors, [], lang);
    assert.equal(r.pass, true, `${lang} ${JSON.stringify(r.mismatches, big)}`);
    assert.deepEqual(msgs(r.gen), warnings, lang);
  }
  return cToHdl(src, { file: 'a.cpp', top, ...opts });
}

test('#1893 the bus: 32 bits at least, a word rounded up to a power of 2 bytes, max_widen_bitwidth= if more; its ports', () => {
  assert.deepEqual([busWidth([8]), busWidth([32, 8]), busWidth([33]), busWidth([192]), busWidth([32], 256), busWidth([512], 64)], [32, 32, 64, 256, 256, 512]);
  assert.deepEqual([1, 8, 9, 32, 33, 192].map(wordBytes), [1, 1, 2, 4, 8, 32]);
  const ps = masterPorts('gmem', 64);
  assert.equal(ps.length, 45);
  assert.deepEqual(['AWADDR', 'WDATA', 'WSTRB', 'ARLEN', 'RDATA', 'BRESP'].map((n) => ps.find((p) => p.name === `m_axi_gmem_${n}`)).map((p) => `${p.dir} ${p.w}`), ['out 64', 'out 64', 'out 8', 'out 8', 'in 64', 'in 2']);
});

const TWO = `void f(char *a, int *b, int n) {
#pragma HLS INTERFACE m_axi port=a depth=8 bundle=gmem
#pragma HLS INTERFACE m_axi port=b depth=8 bundle=gmem
#pragma HLS INTERFACE s_axilite port=return
  for (int i = 0; i < n; i++) { b[i] = a[i] + b[n - 1 - i]; a[i] = (char)i; }
}
int main() {
  char a[8] = { 1, 2, 3, 4, 5, 6, 7, 8 }; int b[8] = { 10, 20, 30, 40, 50, 60, 70, 80 };
  f(a, b, 8); f(a, b, 5);
  return b[0] == 41 ? 0 : 1;
}
`;

test('#1893 two masters on one bundle, a byte on its lane: read and written, their addresses registers of 64 bits', () => {
  const g = cosim(TWO, ['5 warning: the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)', AUTO(5, 2, 'a', 2)], 'f');
  assert.deepEqual(g.axi.lite[0].regs.map((r) => [r.port, r.off, r.words]), [['a_base', 0x10, 2], ['b_base', 0x1c, 2]]);
  assert.equal(g.axi.lite[0].aw, 6);
  assert.deepEqual(g.axi.buses.map((b) => [b.bundle, b.w, b.clients.map((c) => `${c.name} ${c.bytes}`)]), [['gmem', 32, ['a 1', 'b 4']]]);
  assert.ok(!g.ports.some((p) => /^(a|b)_|ap_ce/.test(p.name)));
  assert.ok(/ap_ce/.test(g.hdl));
});

test('#1893 a wrong byte lane is found through the bus', () => {
  const r = cosimulate(TWO, { file: 'a.cpp', top: 'f', lang: 'verilog', alter: (h) => h.replace(/assign (m_axi_gmem_WSTRB) = (\w+);/, "assign $1 = 4'h1;") });
  assert.equal(r.pass, false);
  assert.ok(r.mismatches.some((m) => m.port === 'AXI'));
});

test('#2613 the delays of the buses\' model find a module that does not wait for WREADY or RVALID; without them each is there when asked', () => {
  const src = 'void f(int *d) {\n#pragma HLS INTERFACE m_axi port=d depth=8\n  for (int i = 0; i < 8; i++) d[i] = d[i] + i;\n}\nint main() { int d[8] = { 5, 6, 7 }; f(d); f(d); return 0; }\n';
  const deaf = (n) => (h) => { const t = h.replace(new RegExp(`(assign \\w+ = )m_axi_gmem_${n};`), "$11'b1;"); assert.notEqual(t, h, n); return t; };
  for (const n of ['WREADY', 'RVALID']) {
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang: 'verilog', maxCycles: 2000, busDelays: true, alter: deaf(n) });
    assert.deepEqual([r.ok && r.pass, msgs(r.gen)], [false, [AUTO(3, 2, 'd', 2)]], n);
  }
  const good = [false, true].map((busDelays) => cosimulate(src, { file: 'a.cpp', top: 'f', lang: 'verilog', busDelays }));
  assert.deepEqual(good.map((r) => r.pass), [true, true]);
  assert.ok(good[0].latency.max < good[1].latency.max);
});

test('#1893 offset=direct a port of 64 bits, offset=off none; no s_axilite: control made for a slave address, the block protocol ports', () => {
  const g = cosim(`int f(int *p, int *q, int *r) {
#pragma HLS INTERFACE m_axi port=p depth=4 offset=direct bundle=g0
#pragma HLS INTERFACE m_axi port=q depth=4 bundle=g1
#pragma HLS INTERFACE m_axi port=r depth=4 offset=off bundle=g1
  int s = 0;
  for (int i = 0; i < 4; i++) s += p[i] * q[i] + r[i];
  return s;
}
int main() { int p[4] = { 1, 2, 3, 4 }, q[4] = { 5, 6, 7, 8 }, r[4] = { 0, 0, 0, 0 }; return f(p, q, r) == 70 ? 0 : 1; }
`, [], 'f');
  const names = g.ports.map((p) => p.name).filter((n) => !/^[ms]_axi_/.test(n));
  assert.deepEqual(names, ['ap_clk', 'ap_rst_n', 'ap_start', 'ap_done', 'ap_idle', 'ap_ready', 'ap_return', 'p']);
  assert.equal(g.ports.find((x) => x.name === 'p').w, 64);
  assert.deepEqual(g.axi.lite.map((m) => [m.bundle, m.regs.map((r) => r.port)]), [['control', ['q_base']]]);
});

test('#1893 a pointer to one value (*p) with m_axi: a memory of its depth', () => {
  cosim(`void f(int *d) {
#pragma HLS INTERFACE m_axi port=d depth=1
  *d = *d * 3 + 1;
}
int main() { int d = 4; f(&d); f(&d); return d == 40 ? 0 : 1; }
`, [], 'f');
});

test("#1893 the config's interface directive (syn.directive.interface): a pragma of the top; another function's or mode not", () => {
  const fn = { name: 'f', loc: { line: 3 }, body: { items: [] } };
  addDirectives(fn, ['interface f mode=m_axi depth=5 d', 'interface g mode=m_axi depth=1 x', 'interface f d_i depth=4 mode=ap_fifo', 'interface f mode=ap_ctrl_hs return']);
  // (ap_fifo too, #1901)
  assert.deepEqual(fn.body.items.map((s) => s.pragma.args), [{ mode: 'ap_fifo', depth: '4', port: 'd_i' }, { mode: 'm_axi', depth: '5', port: 'd' }]);
  cosim(`void f(int *d) {
  for (int i = 0; i < 2; i++) d[i] += 1;
}
int main() { int d[2] = { 1, 2 }; f(d); return d[1] == 3 ? 0 : 1; }
`, [AUTO(2, 2, 'd', 2)], 'f', { directives: ['interface f mode=m_axi depth=2 d'] });
});

test('#1893 DATAFLOW: the processes wait together for the bus', () => {
  const g = cosim(`#include <hls_stream.h>
void load(int *in, hls::stream<int> &s) { for (int i = 0; i < 4; i++) s.write(in[i]); }
void store(hls::stream<int> &s, int *out) { for (int i = 0; i < 4; i++) out[i] = s.read() + 1; }
void f(int *in, int *out) {
#pragma HLS INTERFACE m_axi port=in depth=4 bundle=gmem0
#pragma HLS INTERFACE m_axi port=out depth=4 bundle=gmem1
#pragma HLS DATAFLOW
  hls::stream<int, 2> s;
  load(in, s);
  store(s, out);
}
int main() { int a[4] = { 1, 2, 3, 4 }, b[4]; f(a, b); return b[3] == 5 ? 0 : 1; }
`, [], 'f');
  assert.deepEqual(g.axi.buses.map((b) => b.bundle), ['gmem0', 'gmem1']);
});

// (a vector copied, from the last to the first: read over one bus, written over the other)
const VEC = (type, n, port = '') => `#include "hls_vector.h"
#include <complex>
typedef hls::vector<${type}, ${n}> V;
void f(V *a, V *c) {
#pragma HLS INTERFACE m_axi port=a depth=4 bundle=g0${port}
#pragma HLS INTERFACE m_axi port=c depth=4 bundle=g1${port}
  for (int i = 0; i < 4; i++) c[i] = a[3 - i];
}
int main() {
  static V a[4], c[4];
  for (int i = 0; i < 4; i++) for (int j = 0; j < ${n}; j++) a[i][j] = ${/complex/.test(type) ? `${type}(i, j)` : 'i * 2 + j % 3'};
  f(a, c); f(c, a);
  return 0;
}
`;
const buses = (g) => g.axi.buses.map((b) => b.w);

test("#2454 an hls::vector's bus is as wide as the vector, as Vitis HLS's, its elements a memory of their own or not; 1024 bits at most", () => {
  const own = (m) => ['a', 'c'].map((x) => `4 warning: the struct argument '${x}': its members are memories of their own (${m.map((s) => `${x}_ap_d${s}`).join(', ')}); Vitis HLS makes one memory of them (not yet: a member not an integer)`);
  for (const [type, n, w, warnings] of [['float', 4, 128, [...own(['']), AUTO(7, 4, 'a_ap_d', 4)]], ['float', 3, 128, [...own(['']), AUTO(7, 3, 'a_ap_d', 3)]],
    ['std::complex<float>', 2, 128, [...own(['_ap_re', '_ap_im']), AUTO(7, 2, 'a_ap_d_ap_re', 2)]], ['int', 4, 128, []]]) {
    const g = cosim(VEC(type, n), warnings, 'f');
    assert.deepEqual(buses(g), [w, w], `${type} ${n}`);
  }
  const w = (...a) => buses(cToHdl(VEC(...a), { file: 'a.cpp', top: 'f' }));
  assert.deepEqual(w('float', 64), [1024, 1024]);
  assert.deepEqual(w('float', 1), [32, 32]);
  assert.deepEqual(w('float', 2, ' max_widen_bitwidth=512'), [512, 512]);
  assert.deepEqual(w('float', 16, ' max_widen_bitwidth=64'), [512, 512]);
  // (an array in a struct of one's own, and a vector in one: the bus as it was)
  for (const S of ['float d[4];', 'hls::vector<float, 4> v;']) {
    const g = cToHdl(VEC('float', 4).replace('typedef hls::vector<float, 4> V;', `struct V { ${S} };`).replace(/int main[\s\S]*/, ''), { file: 'a.cpp', top: 'f' });
    assert.deepEqual(buses(g), [32, 32], S);
  }
});

test('#2454 a DATAFLOW process that streams vectors from the bus: as wide as the vector too, of integers or not', () => {
  for (const type of ['int', 'float']) {
    const g = cToHdl(`#include "hls_vector.h"
#include "hls_stream.h"
typedef hls::vector<${type}, 8> V;
void load(V *a, hls::stream<V> &s) { for (int i = 0; i < 4; i++) s.write(a[i]); }
void store(hls::stream<V> &s, V *c) { for (int i = 0; i < 4; i++) { c[i] = s.read(); } }
void f(V *a, V *c) {
#pragma HLS INTERFACE m_axi port=a depth=4
#pragma HLS INTERFACE m_axi port=c depth=4
#pragma HLS DATAFLOW
  hls::stream<V> s;
  load(a, s);
  store(s, c);
}
`, { file: 'a.cpp', top: 'f' });
    assert.deepEqual(g.diagnostics.filter((d) => d.severity === 'error'), [], type);
    assert.deepEqual(buses(g), [256], type);
  }
});

// ------------------------------------------------------------------ the corpus (when fetched: npm run test:hls)
const manifest = JSON.parse(fs.readFileSync(new URL('./hls-corpus/manifest.json', import.meta.url), 'utf8'));
const vitis = JSON.parse(fs.readFileSync(new URL('./hls-corpus/vitis.json', import.meta.url), 'utf8'));
const corpusDir = sourceDir(manifest.sources['vitis-hls-examples']);
const fetched = fs.existsSync(corpusDir) ? false : 'the HLS corpus is not fetched (npm run test:hls fetches it)';

// (each design: its warnings, Silinx's own; its ports Vitis HLS's)
const EXPECTED = JSON.parse(fs.readFileSync(new URL('./hls-corpus/expected.json', import.meta.url), 'utf8'));
const CORPUS = JSON.parse(fs.readFileSync(new URL('./c-axi-master.corpus.json', import.meta.url), 'utf8'));

test('#1893 the corpus designs with m_axi and s_axilite: the ports of Vitis HLS 2025.2, co-simulated in VHDL and Verilog', { skip: fetched }, () => {
  for (const [name, warnings] of Object.entries(CORPUS)) {
    const d = manifest.designs.find((x) => x.name === name);
    const texts = Object.fromEntries([...d.files, ...d.tb, ...d.headers].map((f) => [f, fs.readFileSync(path.join(corpusDir, f), 'utf8')]));
    const { unit, headers } = unitOf(d, texts);
    for (const lang of LANGS) {
      const r = cosimulate(unit, { file: d.language === 'c' ? 'unit.c' : 'unit.cpp', headers, top: d.top, files: texts, lang, directives: d.directives, busDelays: lang === 'verilog' });
      assert.deepEqual(r.errors, [], `${name} ${lang}`);
      assert.equal(r.pass, true, `${name} ${lang} ${JSON.stringify(r.mismatches.slice(0, 3), big)}`);
      assert.deepEqual(comparePorts(r.gen.ports, (vitis.designs || vitis)[name].vitis.ports), { same: true, missing: [], extra: [], differ: [] }, `${name} ${lang}`);
      assert.deepEqual(msgs(r.gen), warnings, `${name} ${lang}`);
      // (the bus's own cycles are the design's: a change of the master that costs one is seen here, #10350)
      if (lang === 'vhdl') assert.deepEqual(r.latency, EXPECTED[name].latency, `${name}: its latency on a bus that never waits`);
    }
  }
});
