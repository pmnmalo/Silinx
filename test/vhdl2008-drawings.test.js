// A VHDL-2008 drawing's HDL (#6801's follow-up): its model's vhdlStandard '2008' (kept by every kind's normalizer, set by
// drawingInLanguage from a language id), its combinational processes process(all), its clocked ones with their lists;
// VHDL-93 and Verilog as before. Each kind's HDL compiled and elaborated, no error or warning, in both standards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { viewHdl, drawingInLanguage } from '../core/view-hdl.js';
import { compile, elaborate } from '../core/compile.js';
import { isVhdl2008, modelStandard, sensitivity } from '../core/preferred-language.js';
import { newRegmap } from '../core/regmap.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// an example's drawing in VHDL-93 (the examples are VHDL-2008, #6841: its model's standard left out)
const ex = (f) => { const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', f), 'utf8')); delete m.vhdlStandard; return JSON.stringify(m, null, 2); };
const procs = (text) => text.split('\n').filter((l) => /\bprocess\s*\(/.test(l) && !/^\s*--/.test(l)).map((l) => l.replace(/^.*?process\s*/, 'process ').trim());
// its HDL, compiled and elaborated: the diagnostics
const diags = (path, r) => {
  const lib = compile([{ path: `${path}.vhd`, lang: r.lang, text: r.text }]);
  const d = elaborate(lib, r.module);
  return [...lib.errors, ...d.diags].map((x) => `${x.severity}: ${x.message}`);
};

test('a model\'s standard: VHDL-2008 alone, never with Verilog; a sensitivity list or all', () => {
  assert.deepEqual([{ vhdlStandard: '2008' }, { lang: 'vhdl', vhdlStandard: '2008' }, { lang: 'verilog', vhdlStandard: '2008' }, { vhdlStandard: '93' }, {}, null].map(modelStandard),
    [{ vhdlStandard: '2008' }, { vhdlStandard: '2008' }, {}, {}, {}, {}]);
  assert.deepEqual([{ vhdlStandard: '2008' }, {}].map(isVhdl2008), [true, false]);
  assert.equal(sensitivity({ vhdlStandard: '2008' }, ['a', 'b']), 'all');
  assert.equal(sensitivity({}, ['a', 'b']), 'a, b');
});

for (const [kind, file, text, combinational] of [
  ['state diagram', 'src/traffic.fsm.json', ex('traffic-fpga/src/traffic.fsm.json'), 2],
  ['ASM chart', 'src/speed_ctrl.asm.json', ex('blinky-fpga/src/speed_ctrl.asm.json'), 2],
  ['ASM chart (a timer)', 'src/timer.asm.json', ex('lock-circuit/src/timer.asm.json'), 2],
  ['Petri net', 'src/alarm.pn.json', ex('lock-circuit/src/alarm.pn.json'), 1],
  ['register map', 'src/regs.regs.json', JSON.stringify(newRegmap('regs', 'spi', 'vhdl')), 1],
]) {
  test(`a ${kind} in VHDL-2008: process(all) for its ${combinational} combinational process(es), its clocked ones as before; compiled, no warning`, () => {
    const v93 = drawingInLanguage(file, text, 'vhdl-93') ?? viewHdl(file, text, { linked: () => false });
    const r93 = v93.hdl !== undefined ? { lang: 'vhdl', text: v93.hdl, module: v93.module } : v93;
    const to08 = drawingInLanguage(file, text, 'vhdl-2008');
    assert.equal(to08.model.vhdlStandard, '2008');
    const r08 = { lang: 'vhdl', text: to08.hdl, module: to08.module };
    assert.deepEqual(to08.errors, []);
    const p93 = procs(r93.text), p08 = procs(r08.text);
    assert.equal(p08.length, p93.length);
    assert.equal(p08.filter((p) => p === 'process (all)').length, combinational, p08.join('\n'));
    assert.equal(p93.filter((p) => p === 'process (all)').length, 0);
    // (the clocked ones the same; the text the same but for the sensitivity lists and the drawing's hash)
    assert.deepEqual(p08.filter((p) => p !== 'process (all)'), p93.filter((_, i) => p08[i] !== 'process (all)'));
    const norm = (t) => t.replace(/^-- silinx-sync .*$/m, '').replace(/process\s*\([^)]*\)/g, 'process (…)');
    assert.equal(norm(r08.text), norm(r93.text));
    assert.deepEqual(diags(file, r08), []);
    assert.deepEqual(diags(file, r93), []);
    // in that language already: nothing to do; to VHDL-93 again: its lists; to Verilog: no standard
    assert.equal(drawingInLanguage(file, to08.text, 'vhdl-2008'), null);
    assert.equal(drawingInLanguage(file, to08.text, 'vhdl'), null, 'vhdl: as it is');
    const back = drawingInLanguage(file, to08.text, 'vhdl-93');
    assert.equal('vhdlStandard' in back.model, false);
    assert.deepEqual(procs(back.hdl), p93);
    const vl = drawingInLanguage(file, to08.text, 'verilog');
    assert.deepEqual([vl.model.lang, 'vhdlStandard' in vl.model, /\bprocess\s*\(/.test(vl.hdl)], ['verilog', false, false]);
  });
}
