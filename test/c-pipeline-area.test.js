// Silinx HLS (#2454, core/c-schedule.js, core/c-hdl.js): a loop with a PIPELINE of its own, its inner loops unrolled over
// its arrays' memories up to half the LUTs of the device given, the whole module's (its sub-modules, a region's
// processes), not up to twice its own; with no device, or pipelined automatically, as before. Over half the device, or
// over its multiplier blocks: what the limit of twice makes, never less. What stops a loop is said, with the figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cToHdl } from '../core/c-hdl.js';

const PIPE = '#pragma HLS PIPELINE II=1\n';
/** A sum of each row of an array of 8 memories: `type`'s additions, 8 an iteration when its inner loop is unrolled. */
const SUM = (k, type, pragma = PIPE, op = `A${k}[i][k]`) => `  ${type} A${k}[20][8];
#pragma HLS ARRAY_PARTITION variable=A${k} type=complete dim=2
  for (int i = 0; i < 20; i++) for (int j = 0; j < 8; j++) A${k}[i][j] = a${k}[i * 8 + j];
  for (int i = 0; i < 20; i++) {
${pragma}    ${type} s = 0;
    for (int k = 0; k < 8; k++) s += ${op};
    r${k}[i] = s;
  }
`;
const ARGS = (k, type) => `${type} a${k}[160], ${type} r${k}[20]`;
const FN = (name, parts, first = '') => `void ${name}(${parts.map(([type], k) => ARGS(k, type)).join(', ')}) {\n${first}${parts.map(([type, pragma, op], k) => SUM(k, type, pragma, op)).join('')}}\n`;
const TB = (parts) => `int main() {\n${parts.map(([type], k) => `  static ${type} a${k}[160], r${k}[20];\n  for (int i = 0; i < 160; i++) a${k}[i] = (i * ${7 + k}) % 23 - 5;\n`).join('')}  top(${parts.map((_, k) => `a${k}, r${k}`).join(', ')});\n  return 0;\n}\n`;
const NOT = "this loop's inner loops are not unrolled over its arrays' memories: ";
const said = (g) => g.diagnostics.filter((d) => d.message.startsWith(NOT)).map((d) => `${d.severity} ${d.message.slice(NOT.length)}`);
const make = (src, o = {}) => { const g = cToHdl(src, { file: 'a.c', top: 'top', lang: 'verilog', ...o }); assert.equal(g.ok, true, JSON.stringify(g.diagnostics)); return g; };
const today = (src, o) => make(src, { ...o, roomy: false }), none = (src, o) => make(src, { ...o, banks: false });
// (the cycles of the HDL given, else of that made with the options)
const cycles = (src, parts, o, lang = 'verilog', gen = null) => { const c = cosimulate(src + TB(parts), { file: 'a.c', top: 'top', lang, ...o, ...(gen ? { alter: () => gen.hdl } : {}) }); assert.deepEqual([c.errors, c.mismatches, c.pass], [[], [], true], `${lang} ${JSON.stringify(o)}`); return c.latency.max; };

test('#2454 a loop of floats with its own PIPELINE: unrolled on a device with room, in fewer cycles, right in VHDL and Verilog, nothing said', () => {
  const parts = [['float']], src = FN('top', parts), all = make(src, { luts: 1e9 }), big = { luts: Math.ceil(all.logic.luts * 2) }, small = { luts: all.logic.luts };
  assert.ok(all.logic.luts > 2 * none(src).logic.luts);
  assert.deepEqual([make(src, big).hdl === all.hdl, said(make(src, big))], [true, []]);
  for (const lang of ['vhdl', 'verilog']) assert.ok(cycles(src, parts, big, lang) < cycles(src, parts, {}, lang), lang);
  // (over half the device: as without, said with the figures)
  assert.deepEqual([make(src, small).hdl === none(src, small).hdl, said(make(src, small))], [true, Array(2).fill(`warning about ${all.logic.luts} LUTs, over half the device's ${all.logic.luts}`)]);
});

test('#2454 with no device, and a loop pipelined automatically on any: the limit of twice the LUTs, as before', () => {
  const own = FN('top', [['float']]), auto = FN('top', [['float', '']]);
  for (const [src, o] of [[own, {}], [auto, {}], [auto, { luts: 1e9 }]]) {
    const g = make(src, o);
    assert.deepEqual([g.hdl === today(src, o).hdl, g.hdl === none(src, o).hdl], [true, true]);
    // (the loop that fills the array too: the function's)
    assert.match(said(g).join('\n'), /^(warning about \d+ LUTs, \d+ without\n?){2}$/);
  }
});

test('#2454 a small loop and a large one in a module: over half the device together, the small one unrolled still, no more cycles than before', () => {
  for (const type of ['int', 'short']) {
    const parts = [[type], ['float']], src = `${FN('small', [parts[0]], '#pragma HLS INLINE off\n')}${FN('large', [parts[1]], '#pragma HLS INLINE off\n')}void top(${ARGS(0, type)}, ${ARGS(1, 'float')}) {\n  small(a0, r0);\n  large(a1, r1);\n}\n`;
    const all = make(src, { luts: 1e9 }), o = { luts: 2 * all.logic.luts - 2 }, g = make(src, o);
    assert.deepEqual([g.hdl === today(src, o).hdl, g.hdl === none(src, o).hdl, g.hdl === all.hdl], [true, false, false], type);
    assert.deepEqual(said(g), Array(2).fill(`warning about ${all.logic.luts} LUTs, over half the device's ${o.luts}`));
    const [now, before, off, room] = [cycles(src, parts, o), cycles(src, parts, o, 'verilog', today(src, o)), cycles(src, parts, o, 'verilog', none(src, o)), cycles(src, parts, { luts: 1e9 })];
    assert.ok(now === before && now < off && room < now, `${now} ${before} ${off} ${room}`);
  }
});

test('#2454 a loop with its own PIPELINE and one pipelined automatically in a function: the first unrolled, the second as before, said', () => {
  const parts = [['float'], ['float', '']], src = FN('top', parts), o = { luts: 1e9 }, g = make(src, o);
  const [now, before] = [cycles(src, parts, o), cycles(src, parts, {})];
  assert.ok(now < before, `${now} ${before}`);
  assert.match(said(g).join('\n'), /^(warning about \d+ LUTs, \d+ without\n?){3}$/);
  assert.equal(said(today(src, o)).length, 4);
});

test('#2454 the processes of a region share half the device: each within it and together over it, as before', () => {
  const parts = [['float'], ['float']], src = `${FN('p', [parts[0]])}void top(${ARGS(0, 'float')}, ${ARGS(1, 'float')}) {\n#pragma HLS DATAFLOW\n  p(a0, r0);\n  p(a1, r1);\n}\n`;
  const all = make(src, { luts: 1e9 }), one = make(FN('top', [parts[0]]), { luts: 1e9 }).logic.luts, o = { luts: Math.ceil(one * 3) };
  assert.ok(one <= o.luts / 2 && all.logic.luts > o.luts / 2, `${one} ${all.logic.luts}`);
  const g = make(src, o);
  assert.deepEqual([g.hdl === today(src, o).hdl, g.hdl === all.hdl], [true, false]);
  assert.deepEqual([...new Set(said(g))], [`warning about ${all.logic.luts} LUTs, over half the device's ${o.luts}`]);
  assert.ok(cycles(src, parts, { luts: 1e9 }) < cycles(src, parts, o));
});

test('#2454 over the device\'s multiplier blocks because of it: what the limit of twice makes, the blocks said', () => {
  const parts = [['int'], ['float', PIPE, 'A1[i][k] * 1.5f']], src = `${FN('small', [parts[0]], '#pragma HLS INLINE off\n')}void large(${ARGS(1, 'float')}) {\n#pragma HLS INLINE off\n${SUM(1, 'float', PIPE, 'A1[i][k] * 1.5f')}}\nvoid top(${ARGS(0, 'int')}, ${ARGS(1, 'float')}) {\n  small(a0, r0);\n  large(a1, r1);\n}\n`;
  const all = make(src, { luts: 1e9, mults: 1000 }), least = today(src, { luts: 1e9, mults: 1000 });
  assert.ok(all.made > least.made, `${all.made} ${least.made}`);
  const o = { luts: 1e9, mults: least.made }, g = make(src, o);
  assert.deepEqual([g.hdl === today(src, o).hdl, g.hdl === none(src, o).hdl], [true, false]);
  assert.ok(said(g).every((x) => /multiplier blocks, \d+ at most$/.test(x)) && said(g).length === 2, said(g).join('\n'));
});
