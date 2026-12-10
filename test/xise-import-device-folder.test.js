// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An ISE project imported (server/impl-routes.js importXiseProject) whose .xise lists no UCF (#7317): its constraints file
// in the device's folder its sources share (basys2/constraints/top.ucf, #7013), not at its root; one with its sources at
// the root as before (constraints/top.ucf). core/import-source.js defaultUcf; the browser edition's import the same
// (web/js/api-local.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { exportXise } from '../core/xise.js';
import { defaultUcf } from '../core/import-source.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-xise-import-folder-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const { importXiseProject } = await import('../server/impl-routes.js');
const TOP = 'library ieee; use ieee.std_logic_1164.all;\nentity top is port (sw : in std_logic; led : out std_logic); end top;\narchitecture rtl of top is begin led <= sw; end rtl;\n';
// an .xise of one source at `at`, no UCF
const xise = (at) => exportXise({ name: 'x', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, top: 'top', simTop: '', files: [{ path: at, lang: 'vhdl', role: 'design' }], constraints: null },
  { sources: [{ path: at, lang: 'vhdl', role: 'design' }] });

test('#7317 defaultUcf: the device\'s folder the sources share, else the root', () => {
  assert.equal(defaultUcf([{ path: 'basys2/src/top.vhd' }, { path: 'basys2/sim/tb.vhd' }]), 'basys2/constraints/top.ucf');
  assert.equal(defaultUcf([{ path: 'src/top.vhd' }]), 'constraints/top.ucf');
  assert.equal(defaultUcf([{ path: 'basys2/src/a.vhd' }, { path: 'nexys2/src/b.vhd' }]), 'constraints/top.ucf');
  assert.equal(defaultUcf([]), 'constraints/top.ucf');
});

test('#7317 an .xise with no UCF imported: its constraints in its sources\' device folder; at the root for sources at the root', async () => {
  const a = await importXiseProject(P, 'A', xise('basys2/src/top.vhd'), { 'basys2/src/top.vhd': TOP });
  const pa = await P.readProject('A');
  assert.deepEqual([pa.files.map((f) => f.path), pa.constraints], [['basys2/src/top.vhd'], 'basys2/constraints/top.ucf'], JSON.stringify(a));
  assert.ok(!(await P.fileTree('A')).some((f) => f.startsWith('constraints/')), 'nothing at the root');
  await importXiseProject(P, 'B', xise('src/top.vhd'), { 'src/top.vhd': TOP });
  const pb = await P.readProject('B');
  assert.deepEqual([pb.files.map((f) => f.path), pb.constraints], [['src/top.vhd'], 'constraints/top.ucf']);
});

// #8034 (the maintainer's D4): ISE reads no SystemVerilog: a project's .sv files named once, in one warning, by the
// server's export and the browser's (api-local.js exportZip); none, no warning
test('#8034 an ISE project\'s SystemVerilog sources: one warning naming them; none, none', async () => {
  const { iseSvWarnings, isSystemVerilog } = await import('../core/xise.js');
  assert.deepEqual(['a.sv', 'b.SV', 'c.v', 'd.svh', 'e.vhd', null].map(isSystemVerilog), [true, true, false, false, false, false]);
  assert.deepEqual(iseSvWarnings({ files: [{ path: 'src/a.sv' }, { path: 'src/b.v' }, { path: 'sim/tb.sv' }] }),
    ['src/a.sv, sim/tb.sv: SystemVerilog, which Xilinx ISE does not read (XST, ISim); the Silinx toolchain and AMD Vivado do; the ISE project lists them as Verilog']);
  assert.deepEqual(iseSvWarnings({ files: [{ path: 'src/b.v' }] }), []);
  assert.deepEqual(iseSvWarnings(null), []);
});
