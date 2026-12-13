// An FPGA node's build project in its device's language (#7718, after #7710): core/bench-fpga-project.js nodeProject gives the
// project a node implements its language (deviceLanguage: the node's own, else the project's), so what reads that
// project's VHDL standard reads the node's: Vivado's run.tcl (server/vivado.js vivadoTcl, its read_vhdl's -vhdl2008, per
// file through fileStandard, and the project's) and ISE's project (core/xise.js usesVhdl2008: VHDL-200X). A VHDL-93
// node in a VHDL-2008 project: no -vhdl2008; a VHDL-2008 node in a VHDL-93 project: -vhdl2008; a Verilog node: Verilog; a
// node of no language of its own: the project's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nodeProject } from '../core/bench-fpga-project.js';
import { fileStandard, usesVhdl2008, hdlLanguageOf } from '../core/preferred-language.js';
import { vivadoTcl } from '../server/vivado.js';

const PJ = (std) => ({ name: 'sys', profile: 'system', preferredLanguage: 'vhdl', ...(std ? { vhdlStandard: std } : {}),
  files: [{ path: 'fpga/top.vhd', lang: 'vhdl', role: 'design' }, { path: 'fpga/ctl.vhd', lang: 'vhdl', role: 'design' }, { path: 'pico/main.py', role: 'design' }] });
const NODE = (lang) => ({ id: 'fpga', kind: 'fpga', module: 'top', board: 'arty-a7', variant: '35', ...lang });
// the read_vhdl lines of Vivado's run.tcl for the project `p` (its sources' standards as vivado.js gives them)
const reads = (p) => vivadoTcl({ top: p.top, part: 'xc7a35ticsg324-1L', sources: p.files.filter((f) => f.lang === 'vhdl').map((f) => ({ lang: 'vhdl', buildPath: f.path, vhdl2008: fileStandard(p, f.path) === '2008' })),
  vhdl2008: p.vhdlStandard === '2008' }).split('\n').map((l) => l.trim()).filter((l) => /^read_vhdl /.test(l));

test('#7718 a VHDL-93 node in a VHDL-2008 project: its project VHDL-93, Vivado\'s read_vhdl with no -vhdl2008, no VHDL-200X', () => {
  const p = nodeProject(PJ('2008'), NODE({ lang: 'vhdl' }), 'fpga/top.xdc');
  assert.deepEqual([p.preferredLanguage, p.vhdlStandard, p.top, p.files.map((f) => f.path)], ['vhdl', undefined, 'top', ['fpga/top.vhd', 'fpga/ctl.vhd']]);
  assert.deepEqual(reads(p), ['read_vhdl -library work {fpga/top.vhd}', 'read_vhdl -library work {fpga/ctl.vhd}']);
  assert.equal(usesVhdl2008(p), false);
});

test('#7718 a VHDL-2008 node in a VHDL-93 project: -vhdl2008; a Verilog node: Verilog; a node of no language of its own: the project\'s', () => {
  const p08 = nodeProject(PJ(null), NODE({ lang: 'vhdl', vhdlStandard: '2008' }), 'fpga/top.xdc');
  assert.equal(p08.vhdlStandard, '2008');
  assert.deepEqual(reads(p08), ['read_vhdl -vhdl2008 -library work {fpga/top.vhd}', 'read_vhdl -vhdl2008 -library work {fpga/ctl.vhd}']);
  assert.equal(usesVhdl2008(p08), true);
  assert.equal(hdlLanguageOf(nodeProject(PJ('2008'), NODE({ lang: 'verilog' }), 'fpga/top.xdc')), 'verilog');
  // (its (default), #7629: the project's, either one)
  assert.equal(nodeProject(PJ('2008'), NODE({}), 'fpga/top.xdc').vhdlStandard, '2008');
  assert.equal(nodeProject(PJ(null), NODE({}), 'fpga/top.xdc').vhdlStandard, undefined);
  // (a file's own standard kept over its node's)
  const own = nodeProject({ ...PJ('2008'), files: [{ path: 'fpga/top.vhd', lang: 'vhdl', vhdlStandard: '2008' }] }, NODE({ lang: 'vhdl' }), 'fpga/top.xdc');
  assert.deepEqual(reads(own), ['read_vhdl -vhdl2008 -library work {fpga/top.vhd}']);
});
