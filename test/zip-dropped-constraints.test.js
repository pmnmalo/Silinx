// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Silinx zip imported whose silinx.json's constraints path is dropped (it names the description or a hidden file, #3411)
// or not given, with device folders on (#7013, #7330): its constraints the device's default where its sources are (at the
// root, or in the device's folder they share), never the empty project's made first (xc3s250e/), which is left no
// folder; nothing said missing for it (server/project-zip.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { tmp = await scratchEnv('silinx-zip-dropped-constraints-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const { importProjectEntries } = await import('../server/project-zip.js');
const { gateZip } = await import('../core/import-gate.js');
const { createZip } = await import('../core/zip.js');
const { NODE_CODEC } = await import('../server/impl-routes.js');
const enc = (t) => new TextEncoder().encode(t);
const DEVICE = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };
const VHD = 'library ieee; use ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end top;\narchitecture rtl of top is begin y <= a; end rtl;\n';
// a zip of a description (its constraints `constraints`, its source at `at`) and the source
async function imported(name, at, constraints) {
  const pj = { name: 'x', version: 1, top: 'top', device: DEVICE, board: 'basys2', ...(constraints !== undefined ? { constraints } : {}), files: [{ path: at, lang: 'vhdl', role: 'design' }] };
  const zip = await createZip([{ path: 'silinx.json', data: enc(JSON.stringify(pj)) }, { path: at, data: enc(VHD) }], NODE_CODEC);
  return importProjectEntries(P, name, await gateZip(zip, NODE_CODEC), (m) => new Error(m));
}
const dirs = (name) => fs.readdirSync(P.projectDir(name)).filter((f) => !f.startsWith('.') && fs.statSync(path.join(P.projectDir(name), f)).isDirectory()).sort();

test('#7330 a zip\'s constraints path dropped or not given: the default where its sources are, no empty xc3s250e/, nothing missing', async () => {
  const a = await imported('Za', 'src/top.vhd', 'silinx.json');
  assert.deepEqual([a.project.constraints, a.missing, a.warnings], ['constraints/top.ucf', [], ["silinx.json: constraints path 'silinx.json' dropped: silinx.json, the project's description"]]);
  assert.ok(!dirs('Za').includes('xc3s250e'), dirs('Za').join(', '));
  const b = await imported('Zb', 'basys2/src/top.vhd', '.vscode/tasks.json');
  assert.deepEqual([b.project.constraints, b.missing], ['basys2/constraints/top.ucf', []]);
  assert.ok(!dirs('Zb').includes('xc3s250e'), dirs('Zb').join(', '));
  const c = await imported('Zc', 'basys2/src/top.vhd', undefined);
  assert.deepEqual([c.project.constraints, c.missing, c.warnings], ['basys2/constraints/top.ucf', [], []]);
  // (a path given, kept: as before)
  const d = await imported('Zd', 'basys2/src/top.vhd', 'basys2/constraints/pins.ucf');
  assert.deepEqual([d.project.constraints, d.missing], ['basys2/constraints/pins.ucf', ['basys2/constraints/pins.ucf']]);
});
