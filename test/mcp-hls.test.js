// The MCP server's tools of a C or C++ source (#2674, server/mcp-hls.js), as the C module's processes: C Simulation and
// C/RTL Co-simulation of the test designs (fir, gcd, sort, popcount; stream_sum in C++), the co-simulation in VHDL and
// in Verilog; View C Synthesis Report (#2783: scheduled within the device's multiplier blocks; #2273: a floating-point operation's unit; #2182: a pipelined loop's iteration over several cycles; #2244: a global shared with a sub-module its port); the HDL and the ASM chart made from the C; a C with an error; the errors; #2995: check_syntax with a refused RTL blackbox; #3022: a C source that does not declare a blackbox's function, made; a description no C source declares, a warning of check_syntax; #3558: a source past the limits, its one error.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { MSUM_C, MSUM_V, MDESC, EXT, INC_C, INC_V, IDESC, CHAIN } from './hls-blackbox-ports-lib.mjs';

let tmp;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const DESIGNS = [['fir', 'xc3s250e/src/fir.c', 12], ['gcd', 'xc3s250e/src/gcd.c', 6], ['sort', 'xc3s250e/src/sort.c', 3], ['popcount', 'xc3s250e/src/popcount.c', 257], ['stream_sum', 'xc3s250e/src/stream_sum.cpp', 1]];

before(async () => {
  tmp = await scratchEnv('silinx-mcp-hls-');
  // (the test designs opened as the server makes them: not offered by new_project_from_example, #5108)
  for (const [d] of DESIGNS) await P.createProject({ name: d, template: d, madeBy: 'mcp' });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('c_simulation and c_cosimulation: the test designs\' C, PASS in VHDL and in Verilog', async () => {
  for (const [d, path, calls] of DESIGNS) {
    const s = await ok('hls', { action: 'simulation', project: d, path });
    assert.deepEqual([s.data.exitCode, s.data.calls, s.data.top], [0, calls, d], d);
    assert.ok(s.text.endsWith(`main() returned 0; ${calls} call(s) of '${d}'.\nProcess "C Simulation" completed successfully`), d);
    for (const [language, L] of [['vhdl', 'VHDL'], ['verilog', 'Verilog']]) {
      const c = await ok('hls', { action: 'cosimulation', project: d, path, language });
      assert.deepEqual([c.data.pass, c.data.calls, c.data.mismatches], [true, calls, []], `${d} ${language}`);
      assert.match(c.text, new RegExp(`^C simulation: ${calls} call\\(s\\) of '${d}' replayed on its ${L}\\.\\n`));
      assert.ok(c.text.endsWith(`C/RTL co-simulation PASS: ${calls} call(s), the same results\nProcess "C/RTL Co-simulation" completed successfully`), `${d} ${language}`);
    }
  }
  // fir's output, line by line
  const f = await ok('hls', { action: 'simulation', project: 'fir', path: 'xc3s250e/src/fir.c' });
  assert.deepEqual(f.data.output.slice(0, 2), ['x[0] = 1  y[0] = 1', 'x[1] = 0  y[1] = 3']);
  assert.equal(f.data.output.at(-1), 'PASS');
  // (its latency in cycles)
  assert.deepEqual((await ok('hls', { action: 'cosimulation', project: 'fir', path: 'xc3s250e/src/fir.c' })).data.latency, { min: 2, max: 2, avg: 2 });
});

test('hls: fir\'s module, clock, ports and loop', async () => {
  const r = await ok('hls', { action: 'synthesis_report', project: 'fir', path: 'xc3s250e/src/fir.c' });
  assert.equal(r.text, ['C Synthesis Report of \'fir\' (xc3s250e/src/fir.c, VHDL)', '',
    'Module: sequential, ap_ctrl_hs (ap_clk, ap_rst, ap_start / ap_done / ap_idle / ap_ready), 4 states, 386 register bits',   // (its sum a tree, #2613: was 418)
    'Target clock: 20 ns (the default)', '', 'Ports:',   // (no board: its chip alone, #8150)
    '  ap_clk           in    1 bit', '  ap_rst           in    1 bit', '  ap_start         in    1 bit', '  ap_done          out   1 bit',
    '  ap_idle          out   1 bit', '  ap_ready         out   1 bit', '  x                in   32 bits', '  ap_return        out  32 bits',
    '', 'Loops:', '  line 12   3 iterations; in the state it is in, 0 cycles; unrolled', '  line 17   4 iterations; in the state it is in, 0 cycles; unrolled',
    '', 'Operations over several cycles: 1 state, in the fewest cycles possible at this clock',   // (#10171)
    'Process "View C Synthesis Report" completed successfully'].join('\n'));
  assert.deepEqual(r.data.report.chains.map((c) => c.least), [true]);
  assert.deepEqual(r.data.warnings, []);
});

// #2783: six multiplications in one state on the Basys2-100 (an XC3S100E, 4 MULT18X18s): 4 blocks, the device's limit
test('#2783 c_synthesis_report and c_cosimulation: within the device\'s multiplier blocks, PASS in VHDL and in Verilog', async () => {
  const six = 'int six(short a, short b, short c, short d, short e, short g) {\n  return a * b + c * d + e * g + a * c + b * d + e * a;\n}\n';
  await ok('write_file', { project: 'gcd', path: 'xc3s250e/src/six.c', text: `${six}int main() {\n  return six(3, -4, 5, 6, -7, 8) == 3 * -4 + 5 * 6 + -7 * 8 + 3 * 5 + -4 * 6 + -7 * 3 ? 0 : 1;\n}\n` });
  for (const [variant, units, blocks] of [['100', 4, 4], ['250', 6, 6]]) {
    await ok('set_design_properties', { project: 'gcd', board: 'basys2', variant });
    // (its device's folder, xc3s250e/ with no board, renamed basys2/ with the board, #7410)
    const r = await ok('hls', { action: 'synthesis_report', project: 'gcd', path: 'basys2/src/six.c' });
    assert.ok(r.text.includes(`\nMultipliers: ${units} units, ${blocks} multiplier blocks\n`), `${variant}: ${r.text}`);
    // (a board: its oscillator's clock, #8150)
    assert.ok(r.text.includes('\nTarget clock: 20 ns (the board\'s oscillator)\n'), variant);
    assert.deepEqual(r.data.warnings, []);
    for (const language of ['vhdl', 'verilog']) {
      const c = await ok('hls', { action: 'cosimulation', project: 'gcd', path: 'basys2/src/six.c', language });
      assert.deepEqual([c.data.pass, c.data.mismatches], [true, []], `${variant} ${language}`);
    }
  }
  await ok('delete_file', { project: 'gcd', path: 'basys2/src/six.c' });
});

test('#2454 c_synthesis_report: a local array of vectors whole within half the device\'s block RAMs, else by its elements, said', async () => {
  const src = '#include "hls_vector.h"\ntypedef hls::vector<int, 4> V;\nvoid cp(V a[32], V b[32]) {\n  V t[32];\n  for (int i = 0; i < 32; i++) t[i] = a[i];\n  for (int i = 0; i < 32; i++) b[i] = t[i];\n}\n';
  await ok('set_design_properties', { project: 'gcd', board: 'basys2', variant: '100' });
  await ok('write_file', { project: 'gcd', path: 'basys2/src/cp.cpp', text: src });
  for (const [variant, said] of [['100', true], ['250', false]]) {
    await ok('set_design_properties', { project: 'gcd', board: 'basys2', variant });
    const r = await ok('hls', { action: 'synthesis_report', project: 'gcd', path: 'basys2/src/cp.cpp' });
    assert.equal(r.text.includes("\nLocal arrays of vectors: read and written an element an access; whole vectors would take fewer cycles, but about 4 block RAMs, over half the device's 4\n"), said, `${variant}: ${r.text}`);
    assert.equal(r.data.report.latency.max, said ? 261 : 69, variant);
    assert.deepEqual(r.data.warnings, !said ? [] : [5, 6].flatMap((n) => [`WARNING:SilinxC - "basys2/src/cp.cpp" line ${n}: this loop is pipelined automatically, as Vitis HLS does (II=1): II=4 made (it accesses a memory, an access a state); #pragma HLS PIPELINE off in it turns that off`,
      `WARNING:SilinxC - "basys2/src/cp.cpp" line ${n}: this loop's inner loops are not unrolled over its arrays' memories: about 586 LUTs, 195 without`]), variant);
  }
  await ok('delete_file', { project: 'gcd', path: 'basys2/src/cp.cpp' });
});

// #2273: ALLOCATION of fmul: the three multiplications one unit, a sub-module called three times (its register bits
// 2204 since #6996 placed its operations next to their readers, 2876 before; its latency the same, #7131)
test('#2273 c_synthesis_report and c_cosimulation: ALLOCATION of fmul, one unit and its calls, PASS in VHDL and in Verilog', async () => {
  const fm = 'float fm(float x, float y, float z) {\n#pragma HLS ALLOCATION operation instances=fmul limit=1\n  float p = x * y;\n  float q = p * z;\n  return q * x;\n}\n';
  await ok('write_file', { project: 'gcd', path: 'xc3s250e/src/fm.c', text: `${fm}int main() {\n  return fm(1.5f, -2.0f, 0.25f) == 1.5f * -2.0f * 0.25f * 1.5f ? 0 : 1;\n}\n` });
  await ok('set_design_properties', { project: 'gcd', board: 'basys2', variant: '250' });
  const r = await ok('hls', { action: 'synthesis_report', project: 'gcd', path: 'xc3s250e/src/fm.c' });
  assert.ok(r.text.includes('\nFunctions (the module\'s latency: 61 cycles):\n  ap_unit_fmul_U0  ap_unit_fmul: 3 calls; latency 17 cycles, 19 states, 2172 register bits\n'), r.text);
  assert.ok(!r.text.includes('\nMultipliers:'), r.text);
  assert.deepEqual(r.data.warnings, []);
  for (const language of ['vhdl', 'verilog']) {
    const c = await ok('hls', { action: 'cosimulation', project: 'gcd', path: 'xc3s250e/src/fm.c', language });
    assert.deepEqual([c.data.pass, c.data.mismatches, c.data.latency.max], [true, [], 61], language);
  }
  await ok('delete_file', { project: 'gcd', path: 'xc3s250e/src/fm.c' });
});

// #2182: a pipelined loop too slow for the board's clock, its iteration over two cycles at II=1: said in the loops, no warning
test('#2182 c_synthesis_report and c_cosimulation: a pipelined loop\'s iteration over two cycles at the board\'s clock, PASS in VHDL and in Verilog', async () => {
  const slow = 'int slow(int x) {\n  int s = 0;\n  for (int i = 0; i < 100; i++) {\n#pragma HLS PIPELINE II=1\n    s += x * i + x + i + 1;\n  }\n  return s;\n}\n';
  await ok('write_file', { project: 'gcd', path: 'xc3s250e/src/slow.c', text: `${slow}int main() {\n  return slow(3) == slow(3) ? 0 : 1;\n}\n` });
  await ok('set_design_properties', { project: 'gcd', board: 'basys2', variant: '250' });
  const r = await ok('hls', { action: 'synthesis_report', project: 'gcd', path: 'xc3s250e/src/slow.c' });
  assert.ok(r.text.includes('\nLoops:\n  line 3    100 iterations; II=1 (an iteration over 2 cycles), 101 cycles; pipelined, II=1 asked\n            the least II there is, an iteration in the fewest cycles possible at this clock\n'), r.text);   // (#10171)
  assert.deepEqual(r.data.warnings, []);
  for (const language of ['vhdl', 'verilog']) {
    const c = await ok('hls', { action: 'cosimulation', project: 'gcd', path: 'xc3s250e/src/slow.c', language });
    assert.deepEqual([c.data.pass, c.data.mismatches], [true, []], language);
  }
  await ok('delete_file', { project: 'gcd', path: 'xc3s250e/src/slow.c' });
});

// #11215: a DATAFLOW region's latency said as the least it takes, in the text and in the data; the co-simulation's is longer
test('#11215 c_synthesis_report: a DATAFLOW region\'s latency at least its figure; c_cosimulation measures more', async () => {
  const src = '#define N 4\nvoid a(int x[N], int y[N]) { for (int i = 0; i < N; i++) y[i] = x[i] + 1; }\nvoid b(int y[N], int z[N]) { for (int i = 0; i < N; i++) z[i] = y[i] * 2; }\nvoid r(int x[N], int z[N]) {\n#pragma HLS DATAFLOW\n  int y[N];\n  a(x, y);\n  b(y, z);\n}\n';
  await ok('write_file', { project: 'gcd', path: 'xc3s250e/src/r.c', text: `${src}int main() { int x[N] = { 1, 2, 3, 4 }, z[N] = { 0 }; r(x, z); return z[3] == 10 ? 0 : 1; }\n` });
  const r = await ok('hls', { action: 'synthesis_report', project: 'gcd', path: 'xc3s250e/src/r.c' }), { latency, interval, atLeast } = r.data.report;
  assert.equal(atLeast, true);
  assert.ok(r.text.includes(`\nProcesses (the region's latency: at least ${latency.max} cycles; its interval: at least ${interval.max} cycles, the waits on the FIFOs and buffers not counted):\n`), r.text);
  assert.deepEqual(r.data.warnings, []);
  const c = await ok('hls', { action: 'cosimulation', project: 'gcd', path: 'xc3s250e/src/r.c' });
  assert.ok(c.data.pass && c.data.latency.min > latency.max, JSON.stringify(c.data.latency));
  await ok('delete_file', { project: 'gcd', path: 'xc3s250e/src/r.c' });
});

// #2244: a global a sub-module shares with its caller, a port of it: its function listed, its ports in the HDL, no warning
test('#2244 c_synthesis_report, c_generated and c_cosimulation: a global shared with a sub-module its port, PASS in VHDL and in Verilog', async () => {
  const inc = 'int g;\nvoid inc(int d) {\n#pragma HLS INLINE off\n  for (int i = 0; i < 2; i++) g += d;\n}\nint top(int d) {\n  inc(d);\n  return g;\n}\n';
  await ok('write_file', { project: 'gcd', path: 'xc3s250e/src/inc.c', text: `${inc}int main() {\n  int a = top(1);\n  return a == 2 && top(2) == 6 ? 0 : 1;\n}\n` });
  const r = await ok('hls', { action: 'synthesis_report', project: 'gcd', path: 'xc3s250e/src/inc.c' });
  assert.ok(/\nFunctions \(the module's latency: \d+ cycles\):\n  inc_U0 +inc: 1 call;/.test(r.text), r.text);
  assert.deepEqual(r.data.warnings, []);
  const h = await ok('hls', { action: 'generated', project: 'gcd', path: 'xc3s250e/src/inc.c' });
  assert.match(h.text, /\nentity inc is\n[^)]*\n {4}d : in std_logic_vector\(31 downto 0\);\n {4}g_i : in std_logic_vector\(31 downto 0\);\n {4}g_o : out std_logic_vector\(31 downto 0\);\n {4}g_o_ap_vld : out std_logic\n {2}\);/);
  for (const language of ['vhdl', 'verilog']) {
    const c = await ok('hls', { action: 'cosimulation', project: 'gcd', path: 'xc3s250e/src/inc.c', language });
    assert.deepEqual([c.data.pass, c.data.mismatches], [true, []], language);
  }
  await ok('delete_file', { project: 'gcd', path: 'xc3s250e/src/inc.c' });
});

test('hls: the HDL and the ASM chart made from fir.c', async () => {
  const h = await ok('hls', { action: 'generated', project: 'fir', path: 'xc3s250e/src/fir.c' });
  assert.match(h.text, /^-- Generated by Silinx from fir\.c \(Silinx HLS, compatible with Vitis HLS\): edit the C source\n/);
  assert.match(h.text, /\nentity fir is\n/);
  assert.deepEqual([h.data.module, h.data.language, h.data.sequential], ['fir', 'vhdl', true]);
  const a = await ok('hls', { action: 'generated', project: 'fir', path: 'xc3s250e/src/fir.c', what: 'asm' });
  const m = JSON.parse(a.text);
  assert.deepEqual([m.name, m.clock, m.reset.name], ['fir', 'ap_clk', 'ap_rst']);
  assert.equal(m.nodes.length, 6);
});

test('the C tools: a C with an error, the errors', async () => {
  await ok('write_file', { project: 'fir', path: 'xc3s250e/src/bad.c', text: 'int bad(int a) {\n  return a +;\n}\nint main(void) { return bad(1); }\n' });
  const s = await call('hls', { action: 'simulation', project: 'fir', path: 'xc3s250e/src/bad.c' });
  assert.equal(s.isError, true);
  assert.match(s.text, /^ERROR:SilinxC - "xc3s250e\/src\/bad\.c" line 2: .+\nProcess "C Simulation" failed$/);
  const r = await call('hls', { action: 'synthesis_report', project: 'fir', path: 'xc3s250e/src/bad.c' });
  assert.equal(r.isError, true);
  assert.match(r.text, /^ERROR:SilinxC - "xc3s250e\/src\/bad\.c" line 2: .+\nProcess "View C Synthesis Report" failed$/);
  for (const [name, args, message] of [
    ['hls', { action: 'simulation', path: 'xc3s250e/src/fir.vhd' }, 'path: a C or C++ source of the project (.c, .cpp), not \'xc3s250e/src/fir.vhd\''],
    ['hls', { action: 'cosimulation', path: 'xc3s250e/src/none.c' }, 'no file \'xc3s250e/src/none.c\' in the project \'fir\''],
    ['hls', { action: 'generated', path: 'xc3s250e/src/fir.c', what: 'netlist' }, 'what: one of hdl, asm'],
  ]) {
    const e = await call(name, { project: 'fir', ...args });
    assert.equal(e.isError, true);
    assert.equal(e.text, `${name}: ${message}`);
  }
});

test('#2339 an RTL blackbox with a memory port: the project\'s description, module and C model; C Simulation and C/RTL Co-simulation PASS in VHDL and in Verilog; the report names it', async () => {
  await ok('new_project', { name: 'bbmem' });
  for (const [path, text] of [['xc3s250e/src/msum.json', JSON.stringify(MDESC(), null, 2)], ['xc3s250e/src/msum.cpp', MSUM_C], ['xc3s250e/src/msum.v', MSUM_V], ['xc3s250e/src/top.cpp', EXT]]) await ok('write_file', { project: 'bbmem', path, text });
  const s = await ok('hls', { action: 'simulation', project: 'bbmem', path: 'xc3s250e/src/top.cpp' });
  assert.deepEqual([s.data.exitCode, s.data.calls, s.data.top], [0, 2, 'top']);
  for (const language of ['vhdl', 'verilog']) {
    const c = await ok('hls', { action: 'cosimulation', project: 'bbmem', path: 'xc3s250e/src/top.cpp', language });
    assert.deepEqual([c.data.pass, c.data.calls, c.data.mismatches], [true, 2, []], language);
  }
  const r = await ok('hls', { action: 'synthesis_report', project: 'bbmem', path: 'xc3s250e/src/top.cpp' });
  assert.match(r.text, /RTL blackbox: msum is the module msum \(msum\.v\)/);
  assert.match(r.text, /a_address0 +out +3 bits/);
});

test('#2340 an RTL blackbox in a DATAFLOW region: two processes of its module, a stream between them; C Simulation and C/RTL Co-simulation PASS in VHDL and in Verilog; the report\'s processes', async () => {
  await ok('new_project', { name: 'bbdf' });
  for (const [path, text] of [['xc3s250e/src/inc.json', JSON.stringify(IDESC(), null, 2)], ['xc3s250e/src/inc.cpp', INC_C], ['xc3s250e/src/inc.v', INC_V], ['xc3s250e/src/top.cpp', CHAIN]]) await ok('write_file', { project: 'bbdf', path, text });
  const s = await ok('hls', { action: 'simulation', project: 'bbdf', path: 'xc3s250e/src/top.cpp' });
  assert.deepEqual([s.data.exitCode, s.data.calls, s.data.top], [0, 5, 'top']);
  for (const language of ['vhdl', 'verilog']) {
    const c = await ok('hls', { action: 'cosimulation', project: 'bbdf', path: 'xc3s250e/src/top.cpp', language });
    assert.deepEqual([c.data.pass, c.data.calls, c.data.mismatches], [true, 5, []], language);
  }
  const r = await ok('hls', { action: 'synthesis_report', project: 'bbdf', path: 'xc3s250e/src/top.cpp' });
  assert.match(r.text, /\nRTL blackbox: inc is the module inc \(inc\.v\)\n/);
  assert.match(r.text, /\n {2}inc_bb_U0 {8}inc: the RTL blackbox inc, ended by its ap_done\n {2}inc_bb_U1 {8}inc: the RTL blackbox inc, ended by its ap_done\n\nFIFOs:\n {2}t {16}2 words\n/);
});

test('#2342 an RTL blackbox\'s files written while the project is open: the next tool reads them (the module, the description, the C model)', async () => {
  await ok('new_project', { name: 'bbedit' });
  for (const [path, text] of [['xc3s250e/src/msum.json', JSON.stringify(MDESC(), null, 2)], ['xc3s250e/src/msum.cpp', MSUM_C], ['xc3s250e/src/msum.v', MSUM_V], ['xc3s250e/src/top.cpp', EXT]]) await ok('write_file', { project: 'bbedit', path, text });
  assert.equal((await ok('hls', { action: 'cosimulation', project: 'bbedit', path: 'xc3s250e/src/top.cpp' })).data.pass, true);
  // the module's port renamed: refused, said
  await ok('write_file', { project: 'bbedit', path: 'xc3s250e/src/msum.v', text: MSUM_V.split('m_q0').join('m_qq') });
  const r = await call('hls', { action: 'synthesis_report', project: 'bbedit', path: 'xc3s250e/src/top.cpp' });
  assert.equal(r.isError, true);
  assert.match(r.text, /syn\.blackbox: msum\.json: the argument 'm': the module 'msum' has no port 'm_q0'/);
  // the description corrected: made again
  await ok('write_file', { project: 'bbedit', path: 'xc3s250e/src/msum.json', text: JSON.stringify(MDESC({}, { rtl_ports: { RAM_address: 'm_address0', RAM_clock_enable: 'm_ce0', RAM_write_enable: 'm_we0', RAM_data_write_out: 'm_d0', RAM_data_read_in: 'm_qq' } }), null, 2) });
  assert.equal((await ok('hls', { action: 'cosimulation', project: 'bbedit', path: 'xc3s250e/src/top.cpp' })).data.pass, true);
  // the C model changed: the C simulation runs it
  await ok('write_file', { project: 'bbedit', path: 'xc3s250e/src/msum.cpp', text: MSUM_C.replace('m[i] = m[i] + 1', 'm[i] = m[i] + 2') });
  assert.equal((await ok('hls', { action: 'simulation', project: 'bbedit', path: 'xc3s250e/src/top.cpp' })).data.exitCode, 2);
});

// (#2995) a blackbox refused: check_syntax of the top (the C's module) says the description's error, in its file, not that
// the module is missing, as the interface's Check Syntax; corrected, the module again
test('#2995 an RTL blackbox refused: check_syntax of the C\'s module says the description\'s error, not a missing top; no warnings', async () => {
  await ok('new_project', { name: 'bbcheck' });
  for (const [path, text] of [['xc3s250e/src/msum.json', JSON.stringify(MDESC(), null, 2)], ['xc3s250e/src/msum.cpp', MSUM_C], ['xc3s250e/src/msum.v', MSUM_V], ['xc3s250e/src/top.cpp', EXT]]) await ok('write_file', { project: 'bbcheck', path, text });
  await ok('set_top', { project: 'bbcheck', top: 'top' });
  const a = await ok('check_syntax', { project: 'bbcheck' });
  assert.deepEqual([a.data.ok, a.data.errors, a.data.warnings], [true, [], []]);
  await ok('write_file', { project: 'bbcheck', path: 'xc3s250e/src/msum.v', text: MSUM_V.split('m_q0').join('m_qq') });
  const b = await ok('check_syntax', { project: 'bbcheck' });
  assert.deepEqual([b.data.ok, b.data.errors, b.data.warnings], [false, [{ severity: 'error', file: 'xc3s250e/src/msum.json', line: 1, col: 1, tool: 'SilinxC', message: "syn.blackbox: msum.json: the argument 'm': the module 'msum' has no port 'm_q0'" }], []]);
  assert.equal(b.text, `ERROR:SilinxC - "xc3s250e/src/msum.json" Line 1: syn.blackbox: msum.json: the argument 'm': the module 'msum' has no port 'm_q0'\nProcess "Check Syntax" of <top> failed (1 error(s), 0 warning(s)).`);
  await ok('write_file', { project: 'bbcheck', path: 'xc3s250e/src/msum.v', text: MSUM_V });
  assert.equal((await ok('check_syntax', { project: 'bbcheck' })).data.ok, true);
});

// (#3022) a project with a blackbox and a C source that does not declare its function: that source's module made; with no
// C source of the design declaring it (its C model not one), check_syntax's warning in the description, once
test('#3022 a C source that calls no RTL blackbox: its module made, c_synthesis_report as the interface\'s; a description no C source declares, check_syntax\'s warning', async () => {
  await ok('new_project', { name: 'bbother' });
  for (const [path, text] of [['xc3s250e/src/msum.json', JSON.stringify(MDESC(), null, 2)], ['xc3s250e/src/msum.cpp', MSUM_C], ['xc3s250e/src/msum.v', MSUM_V], ['xc3s250e/src/other.c', 'int f(int a) { return a + 1; }\n']]) await ok('write_file', { project: 'bbother', path, text });
  await ok('set_top', { project: 'bbother', top: 'f' });
  const r = await ok('hls', { action: 'synthesis_report', project: 'bbother', path: 'xc3s250e/src/other.c' });
  assert.match(r.text, /^C Synthesis Report of 'f' \(xc3s250e\/src\/other.c, VHDL\)\n\nModule: combinational\n[\s\S]*completed successfully$/);
  const W = { severity: 'warning', file: 'xc3s250e/src/msum.json', line: 1, col: 1, tool: 'SilinxC', message: "syn.blackbox: msum.json: the function 'msum' is not declared in the C sources: not used" };
  const a = await ok('check_syntax', { project: 'bbother' });
  assert.deepEqual([a.data.ok, a.data.errors, a.data.warnings], [true, [], [W]]);
  // (a C source that calls it: no warning, both modules made)
  await ok('write_file', { project: 'bbother', path: 'xc3s250e/src/top.cpp', text: EXT });
  const b = await ok('check_syntax', { project: 'bbother' });
  assert.deepEqual([b.data.ok, b.data.errors, b.data.warnings], [true, [], []]);
  assert.match((await ok('hls', { action: 'synthesis_report', project: 'bbother', path: 'xc3s250e/src/top.cpp' })).text, /^C Synthesis Report of 'top' \(xc3s250e\/src\/top.cpp, VHDL\)\n[\s\S]*completed successfully$/);
});

test('#3558 the C tools on a source past Silinx HLS\'s limits: its one error each, as the interface\'s, not an exception', async () => {
  let macros = '#define M0 a\n';
  for (let k = 1; k <= 16; k++) macros += `#define M${k} M${k - 1} + M${k - 1}\n`;
  const cases = [
    ['xc3s250e/src/big.c', 'int g[100000000];\nint top(int i) { g[i] = i; return g[i]; }\nint main(void) { return top(3) == 3 ? 0 : 1; }\n', 1, "an array of 100000000 elements: at most 4194304 (Silinx HLS)"],
    ['xc3s250e/src/chain.c', `int top(int a) { return ${Array.from({ length: 10000 }, () => 'a').join(' + ')}; }\nint main(void) { return top(0); }\n`, 1, 'expression more than 1024 operators deep (a chain of 1024 operators, x + x + …, is that deep): split it into several statements'],
    ['xc3s250e/src/macro.c', `${macros}int top(int a) { return M16; }\nint main(void) { return top(0); }\n`, 18, "the expansion of the macro 'M16' is longer than 65536 tokens"],
  ];
  for (const [path, text, line, message] of cases) {
    await ok('write_file', { project: 'fir', path, text });
    for (const [tool, process, args] of [['simulation', 'C Simulation', {}], ['synthesis_report', 'View C Synthesis Report', {}], ['cosimulation', 'C/RTL Co-simulation', {}], ['generated', null, { what: 'hdl' }]]) {
      const r = await call('hls', { action: tool, project: 'fir', path, ...args });
      assert.equal(r.isError, true, `${tool} ${path}`);
      // (the co-simulation's: its C simulation cannot run, as for any error of the source; c_generated's: its own line)
      const first = tool === 'cosimulation' ? `ERROR:SilinxC - "${path}" the C simulation cannot run: the source has errors`
        : tool === 'generated' ? `hls: ${path}: line ${line}: ${message}` : `ERROR:SilinxC - "${path}" line ${line}: ${message}`;
      assert.equal(r.text, process ? `${first}\nProcess "${process}" failed` : first, `${tool} ${path}`);
    }
  }
});
