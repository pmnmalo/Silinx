// A memory's second port in a function's hardware used by another (#10945): a sub-module's, a DATAFLOW process's, and one inside a
// module that waits for an AXI master. The C's results, co-simulated in VHDL and in Verilog; the fault was silent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { bufferOf, verilogBuffer, verilogBufferSignals, vhdlBuffer, vhdlBufferSignals } from '../core/c-process-buffers.js';
import { storageAsked } from '../core/c-mem.js';

const OFF = '#pragma HLS INLINE off', DATAFLOW = '#pragma HLS DATAFLOW', UNROLL = '#pragma HLS UNROLL factor=2';
const bind = (v, type) => `#pragma HLS BIND_STORAGE variable=${v} type=${type}`;
/** A function that reads two elements an iteration, c[i] = a[i] + a[i + 1], and the last. */
const pair = (pragmas, inLoop = UNROLL, T = 'int') => `void A(${T} a[17], int c[17]) {
${pragmas}
  for (int i = 0; i < 16; i++) {
${inLoop}
    c[i] = a[i] + a[i + 1];
  }
  c[16] = a[16];
}
`;
const top = (body, pragmas = '') => `void f(int a[17], int c[17]) {
${pragmas}
  ${body}
}
`;
const BENCH = `int main() {
  int a[17], c[17];
  for (int i = 0; i < 17; i++) { a[i] = i * i + 3; c[i] = 0; }
  f(a, c);
  f(c, a);
  return 0;
}
`;
const FILL = 'for (int i = 0; i < 17; i++) t[i] = a[i];';
const II = (line, n, why) => `${line} warning: this loop is pipelined automatically, as Vitis HLS does (II=1): II=${n} made (${why}); #pragma HLS PIPELINE off in it turns that off`;
const PORT = (line, n = 2) => II(line, n, n === 2 ? "the memory 'a' has two ports, accessed 4 times an iteration" : `the memory 'a' has one port, accessed ${n} times an iteration`);
const CASES = {
  'a sub-module': [pair(OFF) + top('A(a, c);')],
  'a sub-module, BIND_STORAGE ram_t2p': [pair(`${OFF}\n${bind('a', 'ram_t2p')}`, '') + top('A(a, c);')],
  'a sub-module of a sub-module': [`${pair(OFF)}void G(int a[17], int c[17]) {\n${OFF}\n  A(a, c);\n}\n${top('G(a, c);')}`],
  'a sub-module, its caller\'s own array': [pair(OFF) + top(`int t[17]; ${FILL} A(t, c);`)],
  'a sub-module, an array of 8 bits': [pair(OFF, UNROLL, 'unsigned char') + top(`unsigned char t[17]; ${FILL} A(t, c);`)],
  'a sub-module called twice': [pair(OFF) + top('int t[17]; A(a, t); A(t, c);')],
  'its caller\'s array ram_1p: on one port': [pair(OFF) + top(`int t[17];\n${bind('t', 'ram_1p')}\n  ${FILL} A(t, c);`)],
  'its caller\'s array ram_2p, read': [pair(OFF) + top(`int t[17];\n${bind('t', 'ram_2p')}\n  ${FILL} A(t, c);`)],
  'its caller\'s array ram_2p, written': [pair(OFF) + top(`int t[17];\n${bind('t', 'ram_2p')}\n  A(a, t); for (int i = 0; i < 17; i++) c[i] = t[i];`)],
  'a process, the array between two': [pair('') + top('int t[17]; A(a, t); A(t, c);', DATAFLOW)],
  'a process, the top\'s arrays': [pair('') + top('A(a, c);', DATAFLOW)],
  'a process\'s sub-module': [`${pair(OFF)}void G(int a[17], int c[17]) {\n  A(a, c);\n}\n${top('int t[17]; G(a, t); G(t, c);', DATAFLOW)}`],
  'a region in a sub-module': [`${pair('')}void G(int a[17], int c[17]) {\n${OFF}\n${DATAFLOW}\n  int t[17]; A(a, t); A(t, c);\n}\n${top('G(a, c);')}`],
};
const WARNINGS = {
  'a sub-module, BIND_STORAGE ram_t2p': [], 'its caller\'s array ram_1p: on one port': [PORT(3, 3)], 'its caller\'s array ram_2p, read': [PORT(3, 3)],
};
for (const [name, [src]] of Object.entries(CASES)) test(`#10945 a memory's second port: ${name}`, () => {
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(src + BENCH, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual([r.errors, r.mismatches, r.pass], [[], [], true], lang);
    // (ram_t2p asked for, not unrolled: II=1; unrolled by two: both elements of a copy read at once, on one port three reads)
    assert.deepEqual(r.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`), WARNINGS[name] ?? [PORT(3)], lang);
  }
});

test('#10945 the ports of the modules: the caller drives both, or its memory of one is accessed on one', () => {
  const ports = (name) => (cosimulate(CASES[name][0] + BENCH, { file: 'a.cpp', top: 'f', lang: 'verilog' }).gen.hdl.match(/^module A \([\s\S]*?\);/m)[0].match(/\ba_ce\d/g));
  assert.deepEqual(ports('a sub-module'), ['a_ce0', 'a_ce1']);
  assert.deepEqual(ports('a process, the array between two'), ['a_ce0', 'a_ce1']);
  assert.deepEqual(ports('its caller\'s array ram_1p: on one port'), ['a_ce0']);
  assert.deepEqual(ports('its caller\'s array ram_2p, read'), ['a_ce0']);
});

test('#10945 a two-port memory in a module with an AXI master: what is read on either port kept while the bus makes it wait', () => {
  const src = `void f(int a[32], int c[32]) {
#pragma HLS INTERFACE m_axi port=a depth=32 bundle=g0
#pragma HLS INTERFACE m_axi port=c depth=32 bundle=g1
  int t[33];
${bind('t', 'ram_t2p')}
  for (int i = 0; i < 32; i++) t[i] = a[i];
  t[32] = 5;
  for (int i = 0; i < 31; i++) c[i] = c[i + 1] * t[i] + t[i + 1];
}
int main() { int a[32], c[32]; for (int i = 0; i < 32; i++) { a[i] = i * i + 3; c[i] = i; } f(a, c); return 0; }
`;
  for (const lang of ['vhdl', 'verilog']) for (const busDelays of [false, true]) {
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang, busDelays });
    assert.deepEqual([r.errors, r.mismatches, r.pass, r.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`)],
      [[], [], true, [II(8, 2, "the memory 'c' has one port, accessed 2 times an iteration")]], `${lang} ${busDelays}`);
  }
});

const AXI = (x) => `#pragma HLS INTERFACE m_axi port=${x} depth=16 bundle=g${x}`, NOT_OFF = "2 warning: #pragma HLS INLINE off: 'g' is inlined: its caller waits for an AXI master (ap_ce), it would not (not yet)";
const ONE = (line, n, mem = 'a') => II(line, n, `the memory '${mem}' has one port, accessed ${n} times an iteration`);
const axiTop = (pragmas, body) => `void f(int a[16], int b[16], int k) {\n${pragmas}\n${body}\n}
int main() { int a[16], b[16]; for (int i = 0; i < 16; i++) { a[i] = i * 7 - 9; b[i] = 50 - i; } f(a, b, 3); f(b, a, 5); return 0; }
`;
const copy = (pragmas, x = 'b[i] = a[i] + k;') => `  for (int i = 0; i < 16; i++) {\n${pragmas}\n    ${x}\n  }`, BOTH = `${AXI('a')}\n${AXI('b')}`;
const AXI_CASES = {
  'factor=2': [axiTop(BOTH, copy(UNROLL)), [ONE(4, 2)]],
  'factor=4': [axiTop(BOTH, copy('#pragma HLS UNROLL factor=4')), [ONE(4, 4)]],
  'factor=4, PIPELINE off': [axiTop(BOTH, copy('#pragma HLS UNROLL factor=4\n#pragma HLS PIPELINE off')), []],
  'backwards': [axiTop(BOTH, copy(UNROLL, 'b[i] = a[15 - i];')), [ONE(4, 2)]],
  'one bus': [axiTop(BOTH.replaceAll('bundle=gb', 'bundle=ga'), copy(UNROLL)), [ONE(4, 2)]],
  'BIND_STORAGE ram_t2p': [axiTop(`${BOTH}\n${bind('a', 'ram_t2p')}`, copy(UNROLL)), [ONE(5, 2)]],
  'storage_type=ram_t2p': [axiTop(BOTH.replace('bundle=ga', 'bundle=ga storage_type=ram_t2p'), copy(UNROLL)), [ONE(4, 2)]],
  'beside a memory of two ports': [axiTop(AXI('a'), copy(UNROLL)), [ONE(3, 2)]],
  'in a function': [`static void g(int a[16], int b[16], int k) {\n${OFF}\n${copy(UNROLL)}\n}\n${axiTop(BOTH, 'g(a, b, k);')}`, [NOT_OFF, ONE(3, 2)]],
  'in processes, the array between them on two ports': [`static void r(int a[16], int t[16]) {\n${copy(UNROLL, 't[i] = a[i] * 3;')}\n}\nstatic void w(int t[16], int b[16], int k) {\n${copy(UNROLL, 'b[i] = t[i] + k;')}\n}\n${axiTop(`${BOTH}\n${DATAFLOW}`, 'int t[16]; r(a, t); w(t, b, k);')}`,
    [ONE(2, 2), ONE(8, 2, 'b')]],
};
for (const [name, [src, warnings]] of Object.entries(AXI_CASES)) test(`#11540 an unrolled loop over an AXI master's array, on its one port: ${name}`, () => {
  for (const lang of ['vhdl', 'verilog']) for (const busDelays of [false, true]) {
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang, busDelays });
    assert.deepEqual([r.errors, r.mismatches, r.pass], [[], [], true], `${lang} ${busDelays}`);
    assert.deepEqual(r.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`), warnings, lang);
  }
});

test('#10945 the memory between two processes: a second port only where one of them has it', () => {
  const signals = (two) => (sfx) => ({ _address0: ['w', 'r'], _ce0: ['w', 'r'], _we0: ['w'], _d0: ['w'], _q0: ['r'], ...(two ? { _address1: ['r'], _ce1: ['r'], _q1: ['r'] } : {}) }[sfx] || []).map((p) => ({ s: `${p}${sfx}`, w: 8 }));
  const one = bufferOf('b', 256, 8, 8, signals(false)), two = bufferOf('b', 256, 8, 8, signals(true)), conv = (s) => s;
  assert.deepEqual([one.ports.length, two.ports.length], [1, 2]);
  assert.deepEqual(verilogBufferSignals(one), ['  reg [7:0] b [0:255];', '  reg [7:0] b_q;', '  wire [7:0] b_addr;', '  wire b_ce, b_we;', '  wire [7:0] b_d;']);
  assert.deepEqual(verilogBuffer(one, conv, false), ['  assign b_ce = w_ce0 | r_ce0;', '  assign b_addr = w_ce0 ? w_address0 : r_address0;', '  assign b_we = w_we0;', '  assign b_d = w_d0;', '  assign r_q0 = b_q;',
    '  always @(posedge ap_clk) if (b_ce) begin', '    if (b_we) b[b_addr] <= b_d;', '    b_q <= b[b_addr];', '  end']);
  assert.deepEqual(verilogBuffer(two, conv, true).slice(9), ['  assign b_ce1 = r_ce1;', '  assign b_addr1 = r_address1;', "  assign b_we1 = 1'b0;", "  assign b_d1 = 8'd0;", '  assign r_q1 = b_q1;',
    '  always @(posedge ap_clk) if (b_ce1 && ap_ce) begin', '    if (b_we1) b[b_addr1] <= b_d1;', '    b_q1 <= b[b_addr1];', '  end']);
  // (VHDL: both in one process, one driver)
  assert.equal(vhdlBuffer(two, conv, false).filter((l) => l === '  process (ap_clk)').length, 1);
  assert.equal(vhdlBufferSignals(two).length, 2 + 3 * 2);
});

test('#1901 the ports a function\'s pragmas ask for', () => {
  const pragma = (name, args) => ({ kind: 'pragma', pragma: { name, args } });
  const fn = { body: { kind: 'block', items: [pragma('BIND_STORAGE', { variable: 't', type: 'ram_1p' }), { kind: 'block', items: [pragma('BIND_STORAGE', { variable: 'u', type: 'ram_t2p' })] },
    pragma('INTERFACE', { port: 'a', storage_type: 'ram_2p' }), pragma('INTERFACE', { port: 'b' }), pragma('PIPELINE', {})] } };
  assert.deepEqual([...storageAsked(fn)], [['t', '1p'], ['u', 't2p'], ['a', '2p']]);
});
