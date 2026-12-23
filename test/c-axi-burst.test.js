// Silinx HLS: AXI4 bursts on m_axi (#2276, core/c-axi-master.js): a read that misses fetches a burst (ARLEN > 0) into its
// port's buffer, the next reads of it served at once; consecutive writes gathered into a burst (AWLEN > 0), written out
// when the buffer is full, a write does not follow, a read misses or the function is done (ap_done after them). Each
// design co-simulated in VHDL and Verilog through the buses' model (a beat a cycle, then its handshakes now and then late; a fault printed),
// its warnings asserted; the bursts counted on the bus, and the latency against a beat at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { nothingAtOnce } from '../core/c-axi-master.js';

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
  'any element': [ONE('int', 64, 'int k = 1; for (int i = 0; i < 80; i++) { k = (k * 13 + 7) & 63; int v = d[k]; d[(k * 5 + i) & 63] = v + i; }'), 1277, [AFTER]],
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
for (const [name, [src, cycles, warnings]] of Object.entries(ORDER)) test(`#2613 the bus's reads and writes at once, in the C's order: ${name}`, () => {
  assert.equal(cosim(src, warnings, 'f').latency.max, cycles);
});

// (a bus only read: the next burst asked while the last one still comes)
const SUM = (n) => `int f(int *d) {\n${IN('d', n, '')}  int s = 0;\n  for (int i = 0; i < ${n}; i++) s += d[i];\n  return s;\n}\nint main() { static int d[${n}]; for (int i = 0; i < ${n}; i++) d[i] = i * 5 + 2; return f(d) == f(d) ? 0 : 1; }\n`;
test('#2613 a bus only read: 200 elements at one a cycle but for the first', () => {
  assert.equal(cosim(SUM(200), [], 'f').latency.max, 216);
});

test('#2613 a bus with nothing to do at once keeps the master of one burst at a time, no register more: single elements, a few elements only read or only written', () => {
  const c = (n, read, written) => ({ n, read, written, bytes: 4, stride: 4 });
  for (const [clients, one] of [[[c(1, true, true)], true], [[c(1, true, false), c(1, false, true)], true], [[c(15, true, false)], true], [[c(16, true, false)], false], [[c(7, false, true)], true],
    [[c(8, false, true)], false], [[c(4, true, true)], false], [[c(4, true, false), c(4, false, true)], false], [[c(null, true, false)], false]]) assert.equal(nothingAtOnce(clients, 32), one, JSON.stringify(clients));
  assert.equal(nothingAtOnce([c(8, true, false)], 32, { rlen: 4 }), false);
  // (the bits of the registers, the memories' apart: the first and the third as before #2613; the copy had 1631, the 200 elements 936)
  const bits = (src) => [...cToHdl(src, { file: 'a.cpp', top: 'f', lang: 'verilog' }).hdl.matchAll(/^\s*(?:output )?reg\s*(?:signed\s*)?(?:\[(\d+):0\])?\s*([^;,)\n]+)/gm)]
    .reduce((n, [, hi, names]) => (/\[\d+:\d+\]\s*$/.test(names.trim()) ? n : n + (hi ? Number(hi) + 1 : 1) * names.split(',').length), 0);
  assert.deepEqual([bits('void f(int *d) {\n#pragma HLS INTERFACE m_axi port=d depth=1 bundle=gmem\n  *d = *d + 5;\n}\n'), bits(COPY(40)), bits(SUM(10)), bits(SUM(200))], [1516, 1789, 936, 967]);
  assert.equal(cosim(SUM(10), [], 'f').latency.max, 25);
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
