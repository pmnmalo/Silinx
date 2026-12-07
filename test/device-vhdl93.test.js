// A source's VHDL standard its device's (#7710): in a multi-device project, a path in an FPGA's folder takes its device's
// language (core/preferred-language.js pathDeviceLanguage: its own, else the project's, #7629), and an HDL file's standard
// (fileStandard: the drawing's own, the file's own, then its device's, then the project's) follows it: a VHDL-93 FPGA in a
// VHDL-2008 project is VHDL-93, a VHDL-2008 one in a VHDL-93 project VHDL-2008; a path in no FPGA's folder (a
// microcontroller's, the bench's, the root's), a single device project (no System) the project's. A drawing made in
// VHDL-93 (view-hdl drawingInLanguage) generates VHDL-93: no process(all), compiling with no diagnostics.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathDeviceLanguage, fileStandard } from '../core/preferred-language.js';
import { drawingInLanguage } from '../core/view-hdl.js';
import { compile, elaborate } from '../core/compile.js';

const PJ2008 = { preferredLanguage: 'vhdl', vhdlStandard: '2008' }, PJ93 = { preferredLanguage: 'vhdl' };
const SYS = (fpga) => ({ nodes: [{ id: 'pico', kind: 'mcu', board: 'pico' }, { id: 'fpga', kind: 'fpga', board: 'basys2', ...fpga }] });

test('#7710 pathDeviceLanguage: an FPGA\'s folder its device\'s language (its own, else the project\'s); elsewhere none', () => {
  assert.equal(pathDeviceLanguage(PJ2008, SYS({ lang: 'vhdl' }), 'fpga/src/m.fsm.json'), 'vhdl-93');
  assert.equal(pathDeviceLanguage(PJ93, SYS({ lang: 'vhdl', vhdlStandard: '2008' }), 'fpga/m.vhd'), 'vhdl-2008');
  assert.equal(pathDeviceLanguage(PJ2008, SYS({ lang: 'verilog' }), 'fpga/m.v'), 'verilog');
  // (its (default), #7629: the project's)
  assert.equal(pathDeviceLanguage(PJ2008, SYS({}), 'FPGA/m.vhd'), 'vhdl-2008');
  assert.equal(pathDeviceLanguage(PJ93, SYS({}), 'fpga/m.vhd'), 'vhdl-93');
  // (no FPGA's folder: a microcontroller's, the bench's root, another; no System; no path)
  for (const p of ['pico/main.py', 'src/glue.vhd', 'm.vhd', 'other/m.vhd']) assert.equal(pathDeviceLanguage(PJ2008, SYS({ lang: 'vhdl' }), p), null, p);
  assert.equal(pathDeviceLanguage(PJ2008, null, 'fpga/m.vhd'), null);
  assert.equal(pathDeviceLanguage(PJ2008, SYS({ lang: 'vhdl' }), null), null);
});

test('#7710 fileStandard: the drawing\'s own, the file\'s own, then its device\'s, then the project\'s', () => {
  const pj = { ...PJ2008, files: [{ path: 'fpga/own.vhd', lang: 'vhdl', vhdlStandard: '2008' }], sourceLanguage: { 'fpga/d.fsm.json': 'vhdl-2008' } };
  // (its device VHDL-93: the project's VHDL-2008 not taken)
  assert.equal(fileStandard(pj, 'fpga/m.vhd', null, 'vhdl-93'), '93');
  assert.equal(fileStandard(pj, 'fpga/m.vhd', null, null), '2008');
  assert.equal(fileStandard(pj, 'fpga/m.vhd', null, 'verilog'), '2008');
  // (its own first: the file's, the drawing's)
  assert.equal(fileStandard(pj, 'fpga/own.vhd', null, 'vhdl-93'), '2008');
  assert.equal(fileStandard(pj, 'fpga/d.vhd', 'fpga/d.fsm.json', 'vhdl-93'), '2008');
  // (a VHDL-93 project, its device VHDL-2008)
  assert.equal(fileStandard(PJ93, 'fpga/m.vhd', null, 'vhdl-2008'), '2008');
});

test('#7710 a VHDL-2008 drawing made in VHDL-93 (its device\'s): its HDL VHDL-93, no process(all), compiling with no diagnostics', () => {
  const text = fs.readFileSync(new URL('../examples/lock-fpga/src/lock.fsm.json', import.meta.url), 'utf8');
  assert.equal(JSON.parse(text).vhdlStandard, '2008');
  const r = drawingInLanguage('fpga/lock.fsm.json', text, 'vhdl-93');
  assert.equal(r.model.vhdlStandard, undefined);
  assert.equal(r.model.lang, 'vhdl');
  assert.ok(!/process\s*\(\s*all\s*\)/i.test(r.hdl), 'no process(all)');
  const lib = compile([{ path: 'lock.vhd', lang: 'vhdl', text: r.hdl }]);
  assert.deepEqual([...lib.errors, ...elaborate(lib, 'lock').diags].map((d) => `${d.severity}: ${d.message}`), []);
  // (and back to VHDL-2008: process(all) again)
  const back = drawingInLanguage('fpga/lock.fsm.json', r.text, 'vhdl-2008');
  assert.equal(back.model.vhdlStandard, '2008');
  assert.match(back.hdl, /process\s*\(\s*all\s*\)/i);
});
