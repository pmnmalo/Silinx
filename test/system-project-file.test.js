// A new multi-device project's System document (#4702) is written inside the project's folder, through safeJoin as every
// project path (#5344): its name is the project's, which projectDir's rule checks first; a name that would carry a path
// is refused before anything is written.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-system-project-file-test-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');

const listing = () => fs.readdirSync(tmp, { recursive: true }).sort();

test('#5344 #6477 a multi-device project: in its own folder, its bench (its System, no System document)', async () => {
  await P.createProject({ name: 'cd1', kind: 'system' });
  const dir = P.projectDir('cd1');
  assert.deepEqual([fs.existsSync(path.join(dir, 'bench.circ.json')), fs.existsSync(path.join(dir, 'cd1.sys.json'))], [true, false]);
  const pj = await P.readProject('cd1');
  assert.deepEqual([pj.kind, pj.profile, pj.onBench], [undefined, undefined, []]);   // (no device on its bench yet: a circuit, what it is its bench's, no profile, #7925 A3)
});

test('#5344 a multi-device project whose name carries a path: refused, nothing written', async () => {
  const before = listing();
  for (const name of ['../out', 'a/b', 'a\\b', '..', '/tmp/x', 'x/../../y']) {
    await assert.rejects(P.createProject({ name, kind: 'system' }),
      { status: 400, message: `invalid project name '${name}': a letter, then up to 63 letters, digits, - and _` }, name);
  }
  assert.deepEqual(listing(), before);
});

test('#5440 #7925 a multi-device project\'s profile its bench\'s, never written; the old kind id codesign no longer a multi-device project (Pedro: no compatibility)', async () => {
  await P.createProject({ name: 'old1', kind: 'embedded' });
  const file = path.join(P.projectDir('old1'), 'silinx.json');
  // (format 6: what it is read from its bench, no device on it yet a circuit; written by no save)
  assert.deepEqual([JSON.parse(fs.readFileSync(file, 'utf8')).profile, (await P.readProject('old1')).profile, (await P.readProject('old1')).onBench], [undefined, undefined, []]);
  await P.updateProject('old1', pj => ({ ...pj, simTop: '' }));
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).profile, undefined);
  // (the browser edition's reading, its description's profile kept for its migration; the predicate every reader uses: its
  // bench's, never a kind or a profile, #7925)
  const { normalizeProjectJson } = await import('../web/js/project-store.js');
  const { isSystemProject } = await import('../core/project-kind.js');
  assert.deepEqual([normalizeProjectJson({ name: 'old1', profile: 'system' }, 'old1').json.profile, normalizeProjectJson({ name: 'old1', kind: 'codesign' }, 'old1').json.profile,
    isSystemProject({ kind: 'codesign' }), isSystemProject({ kind: 'system' }), isSystemProject({ profile: 'embedded' }), isSystemProject({ kind: 'design' })],
  ['system', 'fpga', false, false, false, false]);   // (an FPGA project's profile written too, #5907)
  const two = [{ id: 'F1', kind: 'fpga', board: 'basys2', type: 'fpga-basys2' }, { id: 'U1', kind: 'mcu', board: 'arduino-uno', type: 'arduino-uno' }];
  assert.deepEqual([isSystemProject({ kind: 'design', onBench: two }), isSystemProject({ kind: 'system', onBench: [] })], [true, false]);
});
