// #12172: a file renamed again while its rename by case alone is still running, its editor not open again yet. By file: the second one, which has
// the name of before, is refused and said; by module: made after the first. Never an editor open under a name that is no file.
// core/file-rename.js alone, then the page's own modules over a disk that does not tell the case apart (test/races/).
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from './races/search.mjs';
import { renamePath } from '../core/file-rename.js';

test('renamePath: a file or a folder the project spells another way is not renamed; the exact name is, by case alone too', async () => {
  const done = [], P = { fileTree: async () => ['src/A.vhd', 'src/b.vhd', 'src/B.vhd', 'Lib/c.vhd'], readFile: async () => '', renameFile: async (n, a, b) => { done.push(`${a} > ${b}`); }, writeFile: async () => {} };
  const r = (from, to) => renamePath(P, 'p', from, to, { follow: false });
  await assert.rejects(r('src/a.vhd', 'src/z.vhd'), { message: "'src/a.vhd' has the name 'src/A.vhd' now: nothing was renamed" });
  await assert.rejects(r('lib', 'other'), { message: "'lib' has the name 'Lib' now: nothing was renamed" });
  assert.deepEqual(done, []);
  await r('src/A.vhd', 'src/a.vhd'); await r('src/b.vhd', 'src/z.vhd'); await r('Lib', 'lib'); await r('empty', 'other');
  assert.deepEqual(done, ['src/A.vhd > src/a.vhd', 'src/b.vhd > src/z.vhd', 'Lib > lib', 'empty > other']);
});

// (the two asked one after the other, the page not waited for between them)
async function twice(seed, first, second) {
  const run = new Run(seed, [], {});
  try {
    await run.start();
    const { page } = run.people.get('Ana'), { renameSource } = page.m.rename;
    await run.go(() => page.open('src/a.vhd'), 20000); await run.go(null, 5000);
    const from = page.said.length;
    await run.go(() => Promise.all([renameSource(...first), renameSource(...second)]), 90000); await run.go(null, 10000);
    const files = Object.keys(await run.world.disk()), open = page.docs().map(d => d.path).filter(p => /^src\/a/i.test(p));
    return { files: files.filter(f => /^src\/a/i.test(f)), open, said: page.said.slice(from).map(s => s.text).filter(t => /Rename|WARNING|ERROR/.test(t)) };
  } finally { run.world.close(); }
}

test('by file: the second is refused and said; the editor is open under the name the file has', async () => {
  for (let i = 0; i < 12; i++) {
    const r = await twice(`f${i}`, ['src/a.vhd', 'src/A.vhd', null, null], ['src/a.vhd', 'src/a_9.vhd', null, null]);
    assert.deepEqual([r.files, r.open], [['src/A.vhd'], ['src/A.vhd']], `f${i}`);
    assert.equal(r.said.length, 2, r.said.join(' / '));
    assert.equal(r.said[0], 'Rename: src/a.vhd → src/A.vhd.');
    assert.match(r.said[1], /'src\/a\.vhd' has the name 'src\/A\.vhd' now: nothing was renamed/);
  }
});

test('by module: the second is made after the first, its editor following', async () => {
  for (let i = 0; i < 12; i++) {
    const r = await twice(`m${i}`, ['src/a.vhd', 'src/A.vhd', 'a', 'A'], ['src/a.vhd', 'src/a_9.vhd', 'a', 'a_9']);
    assert.deepEqual([r.files, r.open], [['src/a_9.vhd'], ['src/a_9.vhd']], `m${i}: ${r.said.join(' / ')}`);
    assert.deepEqual(r.said.filter(t => /WARNING|ERROR/.test(t)), []);
  }
});

test('the refusal has its Portuguese', async () => {
  const { CHECKS_PT_PATTERNS } = await import('../web/js/i18n-checks.js'), said = "'src/a.vhd' has the name 'src/A.vhd' now: nothing was renamed";
  const [re, pt] = CHECKS_PT_PATTERNS.find(([r]) => r.test(said));
  assert.equal(said.replace(re, pt), "'src/a.vhd' tem agora o nome 'src/A.vhd': nada mudou de nome");
});
