// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module placed in a device but not instantiated by its top is not built, and the flow says so (#7197, the project
// model #7189's phase 9: core/top-hierarchy.js notBuilt, notBuiltLine; hierarchySources' notBuilt, server/ise.js
// generateBuild's notes, the Silinx toolchain's and ISE's runs, the browser edition's): the modules of the device's design
// sources outside its top's hierarchy, by name; none when every one is used; a line of information, not a warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { compile } from '../core/compile.js';
import { notBuilt, notBuiltLine, hierarchySources } from '../core/top-hierarchy.js';
import { scratchEnv } from './server-helpers.js';

const V = (name, body = '') => `library ieee;\nuse ieee.std_logic_1164.all;\nentity ${name} is port (a : in std_logic; y : out std_logic); end ${name};\narchitecture r of ${name} is begin ${body || 'y <= a;'} end r;\n`;
const SRC = [{ path: 'src/top.vhd', text: V('top', 'u : entity work.used port map (a, y);') }, { path: 'src/used.vhd', text: V('used') }, { path: 'src/spare.vhd', text: V('spare') }, { path: 'src/old.vhd', text: V('old') }];

test('#7197 notBuilt: the modules its top does not instantiate, by name; none when every one is used', () => {
  const lib = compile(SRC);
  assert.deepEqual(notBuilt(lib, 'top', SRC), [{ module: 'old', file: 'src/old.vhd' }, { module: 'spare', file: 'src/spare.vhd' }]);
  assert.deepEqual(notBuilt(lib, 'top', SRC.slice(0, 2)), []);
  assert.deepEqual(notBuilt(lib, 'nothere', SRC), [], 'no top: nothing said');
  assert.equal(notBuiltLine(notBuilt(lib, 'top', SRC), 'top'), "old (src/old.vhd), spare (src/spare.vhd): not built: the top module 'top' does not instantiate them");
  assert.equal(notBuiltLine([{ module: 'm', file: 'm.v' }], 'top'), "m (m.v): not built: the top module 'top' does not instantiate it");
  assert.equal(notBuiltLine([], 'top'), null);
  assert.deepEqual(hierarchySources(SRC, 'top', { lib }).notBuilt.map((x) => x.module), ['old', 'spare']);
});

let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-not-built-'); P = await import('../server/projects.js'); });
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));

test('#7197 the build of the flows (server/ise.js generateBuild): its notes say the modules not built; its warnings as they were', async () => {
  await P.createProject({ name: 'Nb', board: 'basys2' });
  for (const s of SRC) await P.writeFile('Nb', s.path, s.text);
  await P.updateProject('Nb', (pj) => ({ ...pj, top: 'top' }));
  const { generateBuild } = await import('../server/ise.js');
  const gen = await generateBuild(await P.readProject('Nb'), P.projectDir('Nb'), { sourcesOnly: true });
  assert.deepEqual(gen.notes, ["old (src/old.vhd), spare (src/spare.vhd): not built: the top module 'top' does not instantiate them"]);
  assert.ok(!gen.warnings.some((w) => /not built/.test(w)), 'not a warning');
});
