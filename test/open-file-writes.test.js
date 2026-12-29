// A project's files while another program has one open, by a path longer than Windows's 260 characters, and by a name that
// differs only in its letters' case (#11260): what Windows does its own way. On every system a change is made whole, or
// refused with the project as it was and nothing left beside it. No system's own answer is asked for where they differ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp, P, first;
before(async () => {
  tmp = await scratchEnv('silinx-open-file-');
  P = await import('../server/projects.js');
  await P.createProject({ name: 'A', template: 'gates-fpga' });
  first = (await P.readProject('A')).files[0].path;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const at = rel => path.join(P.projectDir('A'), rel);
const beside = rel => fs.readdirSync(path.dirname(at(rel))).filter(f => f.endsWith('.tmp'));
const missing = async () => (await P.readSources('A')).filter(s => s.missing).map(s => s.path);
// fn's end: 'done', or the code or the message of what refused it
const tried = fn => fn().then(() => 'done', e => e.code || e.message);

test('#11260 a file written while another program reads it: written once it is closed', async () => {
  const fh = await fs.promises.open(at(first), 'r');
  setTimeout(() => fh.close(), 150);
  await P.writeFile('A', first, '-- after\n');
  assert.deepEqual([await P.readFile('A', first), beside(first), await missing()], ['-- after\n', [], []]);
});

test('#11260 a file held open all along: written, renamed and deleted, or refused with the project as it was', async () => {
  const moved = first.replace(/[^/]+$/, 'held.vhd');
  await P.writeFile('A', first, '-- before\n');
  const fh = await fs.promises.open(at(first), 'r');
  try {
    const wrote = await tried(() => P.writeFile('A', first, '-- after\n'));
    assert.equal(await P.readFile('A', first), wrote === 'done' ? '-- after\n' : '-- before\n', wrote);
    const renamed = await tried(() => P.renameFile('A', first, moved)), now = renamed === 'done' ? moved : first;
    assert.deepEqual([fs.existsSync(at(moved)), fs.existsSync(at(first)), await missing()], [renamed === 'done', renamed !== 'done', []], renamed);
    const deleted = await tried(() => P.deleteFile('A', now, { trash: true }));
    assert.deepEqual([fs.existsSync(at(now)), (await P.readProject('A')).files.some(f => f.path === now), await missing()], [deleted !== 'done', deleted !== 'done', []], deleted);
    assert.deepEqual([beside(first), fs.existsSync(at('.silinx/change.json'))], [[], false]);
  } finally { await fh.close(); }
});

test('#11260 a path of more than 260 characters: written, read, renamed, deleted', async () => {
  const long = ['one', 'two', 'three', 'four'].map(n => n.padEnd(60, '_')).join('/'), a = `src/${long}/a.vhd`, b = `src/${long}/b.vhd`;
  assert.ok(at(a).length > 260);
  await P.writeFile('A', a, 'entity a is end;\n');
  assert.equal(await P.readFile('A', a), 'entity a is end;\n');
  await P.renameFile('A', a, b);
  assert.deepEqual([await P.readFile('A', b), await missing(), (await P.readProject('A')).files.some(f => f.path === b)], ['entity a is end;\n', [], true]);
  await P.deleteFile('A', b, { trash: true });
  assert.deepEqual([fs.existsSync(at(b)), await missing()], [false, []]);
});

test('#11260 a file and a folder renamed in the case of their letters alone: the disk and the project say the new name', async () => {
  await P.writeFile('A', 'src/rtl/unit.vhd', 'entity unit is end;\n');
  await P.renameFile('A', 'src/rtl/unit.vhd', 'src/rtl/Unit.vhd');
  assert.ok(fs.readdirSync(at('src/rtl')).includes('Unit.vhd'));
  await P.renameFile('A', 'src/rtl', 'src/RTL');
  assert.ok(fs.readdirSync(at('src')).includes('RTL'));
  assert.deepEqual([await P.readFile('A', 'src/RTL/Unit.vhd'), await missing(), (await P.readProject('A')).files.map(f => f.path).filter(f => /unit/i.test(f))], ['entity unit is end;\n', [], ['src/RTL/Unit.vhd']]);
});
