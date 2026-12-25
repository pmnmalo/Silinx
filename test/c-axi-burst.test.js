// Silinx HLS: AXI4 bursts on m_axi (#2276, core/c-axi-master.js): a read that misses fetches a burst (ARLEN > 0) into its
// port's buffer, the next reads of it served at once; consecutive writes gathered into a burst (AWLEN > 0), written out
// when the buffer is full, a write does not follow, a read misses or the function is done (ap_done after them). Each
// design co-simulated in VHDL and Verilog through the buses' model (a beat a cycle, then its handshakes now and then late; a fault printed),
// its warnings asserted; the bursts counted on the bus, and the latency against a beat at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { nothingAtOnce, readBuffer } from '../core/c-axi-master.js';
import { Rtl } from '../core/c-axi-rtl.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';

const LANGS = ['vhdl', 'verilog'];
const big = (k, v) => (typeof v === 'bigint' ? `${v}` : v);
const AUTO = (line, ii, mem, n) => `${line} warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=${ii} made (the memory '${mem}' has one port, accessed ${n} times an iteration); #pragma HLS PIPELINE off in it turns that off`;
const msgs = (gen) => gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`);

/** The source co-simulated in VHDL and Verilog: its latency the same in both, its warnings. */
function cosim(src, warnings, top, opts = {}) {
  const runs = (busDelays) => LANGS.map((lang) => {
    const r = cosimulate(src, { file: 'a.cpp', lang, top, busDelays, ...opts });
    assert.deepEqual(r.errors, [], lang);
    assert.equal(r.pass, true, `${lang} ${JSON.stringify(r.mismatches, big)}`);
    assert.deepEqual(msgs(r.gen), warnings, lang);
    return r;
  });
  // (the latency: of a bus never late, #2613)
  const [late, out] = [runs(true), runs(false)];
  for (const [vhdl, verilog] of [late, out]) assert.deepEqual(vhdl.latency, verilog.latency);
  return out[0];
}

const COPY = (n, pr = '') => `void f(int *src, int *dst) {
#pragma HLS INTERFACE m_axi port=src depth=${n} bundle=gmem ${pr}
#pragma HLS INTERFACE m_axi port=dst depth=${n} bundle=gmem ${pr}
  for (int i = 0; i < ${n}; i++) dst[i] = src[i] * 3 + 1;
}
int main() {
  int a[${n}], b[${n}];
  for (int i = 0; i < ${n}; i++) a[i] = i * 7 - 50;
  f(a, b);
  for (int i = 0; i < ${n}; i++) if (b[i] != a[i] * 3 + 1) return 1;
  return 0;
}
`;

test('#2276 a copy of 40 words: the reads in bursts of 16 (and the rest), the writes gathered into bursts of 16; fewer cycles than a beat at a time', () => {
  // (the bus model a beat a cycle, #2613)
  const r = cosim(COPY(40), [], 'f');
  assert.equal(r.latency.max, 73);
  // (ARLEN and AWLEN the bursts' lengths less 1, from the adapter's register)
  const g = cToHdl(COPY(40), { file: 'a.cpp', top: 'f', lang: 'verilog' });
  assert.match(g.hdl, /assign m_axi_gmem_ARLEN = ap_t\d+;/);
  // (max_read_burst_length=1 and max_write_burst_length=1: a beat a burst, as before)
  const one = cosim(COPY(40, 'max_read_burst_length=1 max_write_burst_length=1'), [], 'f');
  assert.equal(one.latency.max, 228);
});

test('#2276 a read after a write of the same element (in place): the write in the read buffer, the value read the one written', () => {
  cosim(`void f(int *d) {
#pragma HLS INTERFACE m_axi port=d depth=20
  for (int i = 0; i < 20; i++) d[i] = d[i] + i;
  for (int i = 1; i < 20; i++) d[i] = d[i] + d[i - 1];
}
int main() {
  int d[20];
  for (int i = 0; i < 20; i++) d[i] = 3 * i - 7;
  f(d);
  int s = 3 * 0 - 7 + 0;
  for (int i = 1; i < 20; i++) { s += 3 * i - 7 + i; if (d[i] != s) return 1; }
  return 0;
}
`, [AUTO(3, 2, 'd', 2), AUTO(4, 3, 'd', 3)], 'f');
});

test('#2276 bytes and shorts on a 32-bit bus: several elements a beat, the strobes of each; a struct\'s members', () => {
  cosim(`struct P { short x; char y; };
void f(char *a, short *b, int n) {
#pragma HLS INTERFACE m_axi port=a depth=10 bundle=gmem
#pragma HLS INTERFACE m_axi port=b depth=10 bundle=gmem
  for (int i = 0; i < 10; i++) { b[i] = a[i] * n; a[i] = (char)(i + n); }
}
int main() {
  char a[10]; short b[10];
  for (int i = 0; i < 10; i++) a[i] = (char)(i * 5 - 20);
  f(a, b, 3);
  for (int i = 0; i < 10; i++) if (b[i] != (short)((i * 5 - 20) * 3) || a[i] != (char)(i + 3)) return 1;
  return 0;
}
`, [AUTO(5, 2, 'a', 2)], 'f');
});

test('#2276 a call\'s writes out before ap_done: the next call reads what the last one wrote, through s_axilite\'s control', () => {
  cosim(`void f(int *d, int k) {
#pragma HLS INTERFACE m_axi port=d depth=6
#pragma HLS INTERFACE s_axilite port=k
#pragma HLS INTERFACE s_axilite port=return
  for (int i = 0; i < 6; i++) d[i] = d[i] * 2 + k;
}
int main() {
  int d[6] = { 1, 2, 3, 4, 5, 6 };
  f(d, 1); f(d, 2); f(d, 3);
  return d[5] == ((6 * 2 + 1) * 2 + 2) * 2 + 3 ? 0 : 1;
}
`, [AUTO(5, 2, 'd', 2)], 'f');
});

test('#2276 a pipelined function writing over m_axi in its last stage: ap_done after the write is out (the corpus\'s interface-memory-ram-uram)', () => {
  cosim(`void f(bool w, int a, int *o) {
#pragma HLS INTERFACE m_axi port=o depth=1
#pragma HLS PIPELINE II=1
  if (w) *o = a * 3 + 1;
}
int main() {
  int o = 0, e = 0;
  for (int i = 0; i < 12; i++) { f(i % 3 != 1, i, &o); if (o != (i % 3 != 1 ? i * 3 + 1 : (i - 1) * 3 + 1)) e = 1; }
  return e;
}
`, [], 'f');
});

// (what the bus's reads and writes at once must not change, #2613: a read asked ahead of a write of its beats, a write in a
// beat still on its way, a window's beats given up, a page crossed, a ring full)
const IN = (p, n, x) => `#pragma HLS INTERFACE m_axi port=${p} depth=${n} bundle=gmem ${x}\n`;
const ONE = (t, n, body, x = '') => `typedef ${t} T;\nvoid f(T *d) {\n${IN('d', n, x)}${body}\n}\nint main() { static T d[${n}]; for (int i = 0; i < ${n}; i++) d[i] = (i * 37 + 11) % ${n}; f(d); f(d); return 0; }\n`;
const BOTH = (t, n, body, x = '') => `typedef ${t} T;\nvoid f(T *a, T *b) {\n${IN('a', n, x)}${IN('b', n, x)}${body}\n}\nint main() { static T a[${n}], b[${n}]; for (int i = 0; i < ${n}; i++) { a[i] = (i * 29 + 3) % ${n}; b[i] = i ^ 5; } f(a, b); f(b, a); f(a, b); return 0; }\n`;
const AFTER = "4 warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=3 made (a dependence at this clock: another iteration's read of the memory 'd' must come after this one's write); #pragma HLS PIPELINE off in it turns that off";
const ORDER = {
  'in place': [ONE('int', 70, 'for (int i = 0; i < 70; i++) d[i] = d[i] * 3 + i;'), 166, [AUTO(4, 2, 'd', 2)]],
  'the element before': [ONE('int', 50, 'for (int i = 1; i < 50; i++) d[i] = d[i] + d[i - 1];'), 188, [AUTO(4, 3, 'd', 3)]],
  'written 20 ahead of the reads': [ONE('int', 90, 'for (int i = 0; i < 70; i++) d[i + 20] = d[i] + 1;'), 220, [AUTO(4, 2, 'd', 2)]],
  'backwards': [ONE('int', 50, 'for (int i = 48; i >= 0; i--) d[i] = d[i] + d[i + 1];'), 1031, [AUTO(4, 3, 'd', 3)]],
  'any element': [ONE('int', 64, 'int k = 1; for (int i = 0; i < 80; i++) { k = (k * 13 + 7) & 63; int v = d[k]; d[(k * 5 + i) & 63] = v + i; }'), 1266, [AUTO(4, 2, 'd', 2)]],
  'any element, a clock too short to read after the write in two cycles': [ONE('int', 64, 'int k = 1; for (int i = 0; i < 80; i++) { k = (k * 13 + 7) & 63; int v = d[k]; d[(k * 5 + i) & 63] = v + i; }'), 1277, [AFTER], { clock: 6 }],
  'a histogram': [ONE('int', 64, 'for (int i = 0; i < 200; i++) d[(i * i * 7 + i) & 63] += 1;'), 3016, [AUTO(4, 2, 'd', 2)]],
  'bytes, any element': [ONE('unsigned char', 64, 'for (int i = 0; i < 64; i++) d[(i * 11) & 63] = d[(i * 5) & 63] + i;'), 399, [AUTO(4, 2, 'd', 2)]],
  'a 4 KB page crossed': [BOTH('int', 1060, 'for (int i = 1000; i < 1060; i++) b[i] = a[i] + i;'), 92, []],
  'two reads and a write an iteration': [BOTH('int', 60, 'for (int i = 0; i < 60; i++) b[i] = a[i] + b[i];'), 164, [AUTO(5, 2, 'b', 2)]],
  'written now and then': [BOTH('int', 60, 'for (int i = 0; i < 60; i++) if (a[i] & 4) b[i] = a[i];'), 158, []],
  'only written': [ONE('int', 200, 'for (int i = 0; i < 200; i++) d[i] = i * 3;'), 221, []],
  'bursts of 3': [BOTH('int', 45, 'for (int i = 0; i < 45; i++) b[i] = a[44 - i] + 1;', 'max_read_burst_length=3 max_write_burst_length=3'), 289, []],
  'bursts of 10 shorts': [BOTH('short', 45, 'for (int i = 0; i < 45; i++) b[i] = a[i] + 1;', 'max_read_burst_length=10 max_write_burst_length=10'), 77, []],
  'a bus of 128 bits': [BOTH('int', 50, 'for (int i = 0; i < 50; i++) b[i] = a[i] ^ i;', 'max_widen_bitwidth=128'), 80, []],
};
for (const [name, [src, cycles, warnings, opts]] of Object.entries(ORDER)) test(`#2613 the bus's reads and writes at once, in the C's order: ${name}`, () => {
  assert.equal(cosim(src, warnings, 'f', opts).latency.max, cycles);
});

// (a bus only read: the next burst asked while the last one still comes)
const SUM = (n) => `int f(int *d) {\n${IN('d', n, '')}  int s = 0;\n  for (int i = 0; i < ${n}; i++) s += d[i];\n  return s;\n}\nint main() { static int d[${n}]; for (int i = 0; i < ${n}; i++) d[i] = i * 5 + 2; return f(d) == f(d) ? 0 : 1; }\n`;
test('#2613 a bus only read: 200 elements at one a cycle but for the first', () => {
  assert.equal(cosim(SUM(200), [], 'f').latency.max, 216);
});

test('#2613 a bus with nothing to do at once keeps the master of one burst at a time, single elements, a few elements only read or only written', () => {
  const c = (n, read, written) => ({ n, read, written, bytes: 4, stride: 4 });
  for (const [clients, one] of [[[c(1, true, true)], true], [[c(1, true, false), c(1, false, true)], true], [[c(15, true, false)], true], [[c(16, true, false)], false], [[c(7, false, true)], true],
    [[c(8, false, true)], false], [[c(4, true, true)], false], [[c(4, true, false), c(4, false, true)], false], [[c(null, true, false)], false]]) assert.equal(nothingAtOnce(clients, 32), one, JSON.stringify(clients));
  assert.equal(nothingAtOnce([c(8, true, false)], 32, { rlen: 4 }), false);
  assert.equal(cosim(SUM(10), [], 'f').latency.max, 25);
});

/** A module's bits kept in registers, and in memories. */
const bits = (src) => {
  let regs = 0, mems = 0;
  for (const [, hi, names] of cToHdl(src, { file: 'a.cpp', top: 'f', lang: 'verilog' }).hdl.matchAll(/^\s*(?:output )?reg\s*(?:signed\s*)?(?:\[(\d+):0\])?\s*([^;,)\n]+)/gm)) {
    const w = hi ? Number(hi) + 1 : 1, m = names.trim().match(/\[0:(\d+)\]$/);
    if (m) mems += w * (Number(m[1]) + 1); else regs += w * names.split(',').length;
  }
  return [regs, mems];
};
test('#10129 the bursts\' buffers in distributed memory, those of a few beats in registers, no more beats than the array has', () => {
  // (were all registers: 1516, 1789, 936 and 967 bits)
  assert.deepEqual([bits('void f(int *d) {\n#pragma HLS INTERFACE m_axi port=d depth=1 bundle=gmem\n  *d = *d + 5;\n}\n'), bits(COPY(40)), bits(SUM(10)), bits(SUM(200))],
    [[496, 0], [821, 1552], [424, 512], [455, 512]]);
});

test('#10129 a buffer the bus fills and two arrays\' writes update in one cycle: the last value of each byte read', () => {
  // (a and b on one bus of 128 bits, 16 bytes a beat: the end of a and the start of b in one beat)
  const src = `unsigned f(unsigned char *a, unsigned char *b) {
${IN('a', 70, 'max_widen_bitwidth=128')}${IN('b', 70, 'max_widen_bitwidth=128')}  unsigned s = 0;
  for (int k = 0; k < 3; k++) for (int i = 0; i < 70; i++) {
#pragma HLS PIPELINE off
    unsigned char x = a[i], y = b[69 - i];
    a[i] = y + k; b[69 - i] = x + i; s = s * 3 + a[i] + b[i];
  }
  return s;
}
int main() { static unsigned char a[70], b[70]; for (int i = 0; i < 70; i++) { a[i] = i * 7 + 3; b[i] = i ^ 21; } f(a, b); f(a, b); return 0; }
`;
  assert.match(cToHdl(src, { file: 'a.cpp', top: 'f', lang: 'verilog' }).hdl, /reg \[7:0\] ap_m_m_gmem_rbuf0_p1_b15 \[0:15\];/);
  assert.ok(cosim(src, [], 'f').latency.max > 0);
});

// (the generated HDL driven directly, a memory of bytes behind each bus: the co-simulation refuses an access past depth=)
const PAST = (bundles, dw) => `module tb;
  reg clk = 0, rst_n = 0, start = 0; wire done; reg [63:0] a = 64'h103, b = 64'h203; reg [7:0] m [0:1023]; integer i, n = 0;
  always #5 clk = ~clk;
${bundles.map((g) => `  wire ${g}arv, ${g}awv, ${g}wv, ${g}br, ${g}rr, ${g}wl; wire [63:0] ${g}ara, ${g}awa; wire [7:0] ${g}arl; wire [${dw - 1}:0] ${g}wd; wire [${dw / 8 - 1}:0] ${g}ws; reg [${dw - 1}:0] ${g}rd = 0;
  reg ${g}rv = 0, ${g}bv = 0, ${g}wo = 0; reg [63:0] ${g}ra = 0, ${g}wa = 0; reg [8:0] ${g}rn = 0; integer ${g}k;
  always @(posedge clk) begin
    if (${g}arv && ${g}rn == 0) begin ${g}ra <= ${g}ara; ${g}rn <= ${g}arl + 1; end
    if (${g}rn != 0 && (!${g}rv || ${g}rr)) begin ${g}rv <= 1; for (${g}k = 0; ${g}k < ${dw / 8}; ${g}k = ${g}k + 1) ${g}rd[8 * ${g}k +: 8] <= m[${g}ra + ${g}k]; ${g}ra <= ${g}ra + ${dw / 8}; ${g}rn <= ${g}rn - 1; end else if (${g}rr) ${g}rv <= 0;
    if (${g}awv && !${g}wo && !${g}bv) begin ${g}wo <= 1; ${g}wa <= ${g}awa; end
    if (${g}wv && ${g}wo) begin for (${g}k = 0; ${g}k < ${dw / 8}; ${g}k = ${g}k + 1) if (${g}ws[${g}k]) m[${g}wa + ${g}k] <= ${g}wd[8 * ${g}k +: 8]; ${g}wa <= ${g}wa + ${dw / 8}; if (${g}wl) begin ${g}wo <= 0; ${g}bv <= 1; end end
    if (${g}bv && ${g}br) ${g}bv <= 0;
  end`).join('\n')}
  f dut(.ap_clk(clk), .ap_rst_n(rst_n), .ap_start(start), .ap_done(done), .a(a), .b(b)${bundles.map((g) => `, .m_axi_${g}_ARVALID(${g}arv), .m_axi_${g}_ARREADY(${g}rn == 0), .m_axi_${g}_ARADDR(${g}ara), .m_axi_${g}_ARLEN(${g}arl), .m_axi_${g}_RVALID(${g}rv), .m_axi_${g}_RREADY(${g}rr), .m_axi_${g}_RDATA(${g}rd), .m_axi_${g}_RLAST(1'b0), .m_axi_${g}_RID(1'b0), .m_axi_${g}_RUSER(1'b0), .m_axi_${g}_RRESP(2'b0)
    , .m_axi_${g}_AWVALID(${g}awv), .m_axi_${g}_AWREADY(!${g}wo && !${g}bv), .m_axi_${g}_AWADDR(${g}awa), .m_axi_${g}_WVALID(${g}wv), .m_axi_${g}_WREADY(${g}wo), .m_axi_${g}_WDATA(${g}wd), .m_axi_${g}_WSTRB(${g}ws), .m_axi_${g}_WLAST(${g}wl), .m_axi_${g}_BVALID(${g}bv), .m_axi_${g}_BREADY(${g}br), .m_axi_${g}_BRESP(2'b0), .m_axi_${g}_BID(1'b0), .m_axi_${g}_BUSER(1'b0)`).join('')});
  initial begin
    for (i = 0; i < 1024; i = i + 1) m[i] = i * 7 + (i >> 5);
    #22 rst_n = 1; @(posedge clk); #1 start = 1;
    while (!done && n < 5000) begin @(posedge clk); #1 n = n + 1; end
    start = 0; repeat (3) @(posedge clk);
    for (i = 0; i < 34; i = i + 1) $display("m %0d", m[64'h202 + i]);
    $finish;
  end
endmodule`;
test('#10148 a depth= smaller than what the C accesses: the bursts no longer than the buffer, whose beats do not overwrite each other', () => {
  // (17 bytes said, 32 accessed, from the last byte of a word on: 9 beats of 32 bits, a buffer of 8)
  const m = Array.from({ length: 1024 }, (_, i) => (i * 7 + (i >> 5)) & 255), want = m.slice(0x202, 0x202 + 34).map((v, i) => (i >= 1 && i < 33 ? (m[0x103 + i - 1] + 1) & 255 : v));
  // (each on a bus of its own, one burst at a time; both on one, a small one beside a large; twice)
  for (const [bundles, da, db, one] of [[['ga', 'gb'], 17, 17, true], [['g', 'g'], 17, 200, false], [['g', 'g'], 200, 17, false]]) for (const lang of ['vhdl', 'verilog']) {
    const c = (n, read) => ({ n, read, written: !read, bytes: 1, stride: 1 });
    assert.equal(nothingAtOnce(bundles[0] === bundles[1] ? [c(da, true), c(db, false)] : [c(da, true)], 32), one);
    const g = cToHdl(`void f(unsigned char *a, unsigned char *b) {
#pragma HLS INTERFACE m_axi port=a depth=${da} bundle=${bundles[0]} offset=direct
#pragma HLS INTERFACE m_axi port=b depth=${db} bundle=${bundles[1]} offset=direct
  for (int k = 0; k < 2; k++) for (int i = 0; i < 32; i++) {
#pragma HLS PIPELINE off
    b[i] = a[i] + 1;
  }
}
`, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual(g.diagnostics, []);
    const r = simulate([{ path: `f.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: g.hdl }, { path: 'tb.v', text: PAST([...new Set(bundles)], 32) }], 'tb', { until: 1e9 });
    assert.deepEqual(r.errors, [], lang);
    assert.deepEqual(r.sim.log.map((e) => String(e.text).trim()).filter((l) => l.startsWith('m ')), want.map((v) => `m ${v}`), `depth ${da} and ${db}, ${lang}`);
  }
});

test('#10149 a negative index reaches the bytes before the pointer (the generated HDL driven directly: the C simulation refuses it)', () => {
  const m = Array.from({ length: 1024 }, (_, i) => (i * 7 + (i >> 5)) & 255);
  for (const [type, lang] of [['int', 'vhdl'], ['int', 'verilog'], ['short', 'verilog'], ['long long', 'verilog']]) {
    const g = cToHdl(`void f(unsigned char *a, unsigned char *b) {
#pragma HLS INTERFACE m_axi port=a depth=8 bundle=ga offset=direct
#pragma HLS INTERFACE m_axi port=b depth=8 bundle=gb offset=direct
  for (${type} i = 0; i < 20; i++) b[10 - i] = a[8 - i] + 1;
}
`, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual(g.diagnostics, []);
    const r = simulate([{ path: `f.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: g.hdl }, { path: 'tb.v', text: PAST(['ga', 'gb'], 32).replace("64'h202 + i", "64'h1f0 + i") }], 'tb', { until: 1e9 });
    assert.deepEqual(r.errors, [], lang);
    // (b at 0x203, a at 0x103: b[10] to b[-9] written)
    const want = Array.from({ length: 34 }, (_, k) => { const i = 0x203 + 10 - (0x1f0 + k); return i >= 0 && i < 20 ? (m[0x103 + 8 - i] + 1) & 255 : m[0x1f0 + k]; });
    assert.deepEqual(r.sim.log.map((e) => String(e.text).trim()).filter((l) => l.startsWith('m ')), want.map((v) => `m ${v}`), `${type}, ${lang}`);
  }
});

test('#10350 a beat of a read buffer chosen by a tree of multiplexers, a level a bit of its place, not a chain of one a beat', () => {
  // (a window of 256 beats, max_read_burst_length=256, was a path of 89 ns on the Artix-7)
  for (const [n, levels] of [[2, 1], [16, 4], [256, 8]]) {
    const r = new Rtl(), lg = Math.log2(n), at = r.in('at', lg), b = readBuffer(r, 'b', 32, n, 1), q = b.at(at);
    const depth = new Map();
    for (const x of r.g.needed([q])) depth.set(x.id, Math.max(0, ...(x.args || []).map((a) => depth.get(a) ?? 0)) + (x.op === 'mux' ? 1 : 0));
    // (in memory, a level more: the byte's mark made a mask)
    assert.equal(depth.get(q), n < 4 ? levels : levels + 1, `${n} beats`);
  }
});

test('#10129 the buffer of the beats read alone, 2 beats in registers, 16 and 64 in memory: random fills and two writers, the same bytes of one beat too (one array passed twice), against a model', () => {
  for (const n of [2, 16, 64]) for (const lang of ['vhdl', 'verilog']) {
    const r = new Rtl(), lg = Math.log2(n), names = [['fill', 1], ['into', lg], ['data', 32], ['at', lg], ...[0, 1].flatMap((k) => [[`on${k}`, 1], [`sl${k}`, lg], [`d${k}`, 32], [`m${k}`, 4]])];
    const p = Object.fromEntries(names.map(([x, w]) => [x, r.in(x, w)]));
    const mask = (m) => [0, 1, 2, 3].map((k) => r.mux(r.slice(m, k, k), r.const(255, 8), r.const(0, 8))).reduce((lo, hi) => r.cat(hi, lo));
    const b = readBuffer(r, 'b', 32, n, 2);
    r.out('q', 32, b.at(p.at));
    b.wire(p.fill, p.into, p.data, [0, 1].map((k) => ({ on: p[`on${k}`], sl: p[`sl${k}`], x: { dsh: p[`d${k}`], bm: mask(p[`m${k}`]), sm: p[`m${k}`] } })));
    const ports = [{ name: 'ap_clk', dir: 'in', w: 1 }, { name: 'ap_rst_n', dir: 'in', w: 1 }, ...names.map(([name, w]) => ({ name, dir: 'in', w })), { name: 'q', dir: 'out', w: 32 }];
    const inner = lang === 'vhdl' ? 'library ieee;\nuse ieee.std_logic_1164.all;\nentity nothing is port (c : in std_logic); end nothing;\narchitecture a of nothing is begin end a;\n' : 'module nothing(input c);\nendmodule\n';
    const hdl = inner + r.write(lang, { name: 'buf16', src: 'a test', ports, instance: { module: 'nothing', map: [['c', 'ap_clk']] }, nets: [] });
    // (each beat filled first, then anything)
    let x = 77;
    const R = (k) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % k; };
    const model = Array(n).fill(0), steps = [], want = [];
    for (let i = 0; i < 400; i++) {
      const v = { fill: i < n ? 1 : +(R(3) === 0), into: i < n ? i : R(n), data: R(2 ** 32), at: i < n ? 0 : R(n) };
      for (const k of [0, 1]) Object.assign(v, { [`on${k}`]: i < n ? 0 : R(2), [`sl${k}`]: R(3) ? R(n) : v.into, [`d${k}`]: R(2 ** 32), [`m${k}`]: R(16) });
      if (R(2)) v.sl1 = v.sl0;
      for (const k of [0, 1]) if (v[`on${k}`]) for (let j = 0; j < 4; j++) if ((v[`m${k}`] >> j) & 1) { const f = 255 * 2 ** (8 * j); model[v[`sl${k}`]] = ((model[v[`sl${k}`]] & ~f) | (v[`d${k}`] & f)) >>> 0; }
      if (v.fill) model[v.into] = v.data;
      steps.push(`    ${names.map(([y, w]) => `${y} = ${w}'d${v[y]};`).join(' ')} @(posedge clk); #1`);
      if (i >= n) { const at = R(n); steps.push(`    fill = 0; on0 = 0; on1 = 0; at = ${lg}'d${at}; #1 $display("q %h", q);`); want.push(`q ${model[at].toString(16).padStart(8, '0')}`); } else steps.push('    ;');
    }
    const tb = `module tb;\n  reg clk = 0, rst_n = 0; wire [31:0] q;\n${names.map(([y, w]) => `  reg [${w - 1}:0] ${y} = 0;`).join('\n')}
  buf16 dut(.ap_clk(clk), .ap_rst_n(rst_n), ${names.map(([y]) => `.${y}(${y})`).join(', ')}, .q(q));\n  always #5 clk = ~clk;\n  initial begin\n    #22 rst_n = 1; @(posedge clk); #1;\n${steps.join('\n')}\n    $finish;\n  end\nendmodule\n`;
    const s = simulate([{ path: `f.${lang === 'vhdl' ? 'vhd' : 'v'}`, text: hdl }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
    assert.deepEqual(s.errors, [], lang);
    assert.deepEqual(s.sim.log.map((e) => String(e.text).trim()).filter((l) => l.startsWith('q ')), want, `${n} beats, ${lang}`);
  }
});

/** A loop over m_axi arrays drawn from a seed: reads and writes at any elements, of any widths, with any bursts. */
function drawn(seed) {
  let x = Math.imul(seed, 0x9e3779b1) >>> 0 || 1;
  const R = (k) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % k; }, pick = (...a) => a[R(a.length)];
  const n = pick(20, 64, 100), two = R(2), opts = `${pick('', 'max_read_burst_length=4', 'max_read_burst_length=32')} ${pick('', 'max_write_burst_length=4', 'max_write_burst_length=2')} ${pick('', 'max_widen_bitwidth=128')}`;
  const at = () => `${two && R(2) ? 'b' : 'a'}[${pick(`(i+${R(9)})%${n}`, `(i*${1 + R(7)}+${R(9)})%${n}`, `${n - 1}-i%${n}`, `k%${n}`)}]`;
  const line = () => pick(`${at()} = ${at()} + i;`, `${at()} += ${1 + R(9)};`, `if (v & ${1 + R(3)}) ${at()} = v;`, `v += ${at()};`, `${at()} = i * ${1 + R(9)};`);
  const loop = () => `  for (int i = 0; i < ${pick(20, 40, 60)}; i++) { k = (k * 13 + 7) & 1023; ${Array.from({ length: 1 + R(3) }, line).join(' ')} }`;
  return `typedef ${pick('int', 'short', 'unsigned char', 'long long')} T;\nint f(T *a${two ? ', T *b' : ''}) {\n${IN('a', n, opts)}${two ? IN('b', n, opts) : ''}  int v = 0, k = 1;\n${Array.from({ length: 1 + R(2) }, loop).join('\n')}\n  return v;\n}
int main() { static T a[${n}], b[${n}]; for (int i = 0; i < ${n}; i++) { a[i] = i * 7 + 3; b[i] = i ^ 21; } f(a${two ? ', b' : ''}); f(a${two ? ', b' : ''}); return 0; }\n`;
}
test('#2613 the bus\'s reads and writes at once, in the C\'s order: 30 loops drawn from seeds', () => {
  for (let seed = 1; seed <= 30; seed++) for (const [lang, busDelays] of [['vhdl', seed % 2 === 0], ['verilog', seed % 2 === 1]]) {
    const r = cosimulate(drawn(seed), { file: 'a.cpp', lang, top: 'f', busDelays });
    assert.deepEqual([r.errors, r.pass], [[], true], `seed ${seed}, ${lang}: ${JSON.stringify(r.mismatches, big)}\n${drawn(seed)}`);
  }
});

test("#10903 the write buffer's strobes in a memory one bit wide: its VHDL gives a std_logic no vector", () => {
  const src = COPY(64), gen = cToHdl(src, { file: 'a.cpp', lang: 'vhdl', top: 'f' });
  assert.deepEqual(gen.errors ?? [], []);
  const strobes = [...gen.hdl.matchAll(/signal (ap_m_\w*_wst\w*_q0) : unsigned\(0 downto 0\);/g)].map((m) => m[1]);
  assert.ok(strobes.length > 0, 'a memory of strobes one bit wide');
  for (const s of strobes) assert.match(gen.hdl, new RegExp(`^  \\w+ <= unsigned\\(${s}\\);`, 'm'));
  for (const s of strobes) assert.doesNotMatch(gen.hdl, new RegExp(`\\(0\\) <= ${s};`));
  const lib = compile([{ path: 'a.vhd', lang: 'vhdl', text: gen.hdl }]), design = elaborate(lib, 'f');
  assert.deepEqual(designChecks(lib, design, { sources: [{ path: 'a.vhd', lang: 'vhdl', text: gen.hdl }] }).filter((d) => d.severity === 'error').map((d) => d.message), []);
});
