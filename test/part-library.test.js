// The user's library of part packages (#6394): core/part-library.js over a store (added written back, a replacement
// only when asked, removed, at most MAX_LIBRARY_PARTS, each part checked again on every read and one changed outside
// Silinx left out with its reason), and the local server's store, server/part-library.js (~/.silinx/parts/: its
// files only, a link or a folder of that name or an oversized file left out).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readLibrary, libraryPart, addToLibrary, removeFromLibrary, MAX_LIBRARY_PARTS } from '../core/part-library.js';
import { PartError, PART_LIMITS } from '../core/part-check.js';
import { scratchEnv } from './server-helpers.js';

const TEXT = fs.readFileSync(new URL('./fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
const memory = (kept = new Map()) => ({ kept, list: async () => [...kept].map(([id, text]) => ({ id, text })), write: async (id, t) => { kept.set(id, t); }, remove: async (id) => { kept.delete(id); } });
const withId = (id) => TEXT.replace('"id": "maj3"', `"id": "${id}"`);

test('#6394 added (written back), listed, read by id, replaced only when asked, removed', async () => {
  const s = memory();
  const r = await addToLibrary(s, JSON.stringify(JSON.parse(TEXT)));
  assert.deepEqual([r.part.id, r.replaced], ['maj3', false]);
  assert.equal(s.kept.get('maj3'), TEXT, 'written back from what passed');
  await assert.rejects(addToLibrary(s, TEXT), { message: 'your library has a part maj3 already (replace: true replaces it)' });
  assert.equal((await addToLibrary(s, TEXT, { replace: true })).replaced, true);
  assert.equal((await libraryPart(s, 'maj3')).part.number, 'MAJ3');
  assert.equal(await libraryPart(s, 'other'), null);
  await removeFromLibrary(s, 'maj3');
  assert.deepEqual((await readLibrary(s)).parts, []);
  await assert.rejects(removeFromLibrary(s, 'maj3'), { message: 'your library has no part maj3' });
  await assert.rejects(addToLibrary(s, '{"format":"x"}'), (e) => e instanceof PartError && e.message === 'the part\'s "format" is not "silinx-part"');
  assert.equal(s.kept.size, 0, 'a refused part kept nothing');
});

test('#6394 read back: each part checked again, one changed outside Silinx left out with its reason, its name not its id too', async () => {
  const s = memory(new Map([['maj3', TEXT], ['bad', withId('bad').replace('"ttl"', '"ecl"')], ['wrong', TEXT], ['huge', ' '.repeat(PART_LIMITS.bytes + 1)]]));
  const r = await readLibrary(s);
  assert.deepEqual(r.parts.map((x) => x.part.id), ['maj3']);
  assert.deepEqual(r.dropped, ['bad: "family" is not one of ttl, cmos', 'huge: the part\'s file is over 64 KB', 'wrong: its id "maj3" is not its name in the library']);
});

test('#6394 at most MAX_LIBRARY_PARTS', async () => {
  const s = memory(new Map(Array.from({ length: MAX_LIBRARY_PARTS }, (_, k) => [`p${String(k).padStart(3, '0')}`, withId(`p${String(k).padStart(3, '0')}`)])));
  await assert.rejects(addToLibrary(s, withId('one_more')), { message: `your library holds at most ${MAX_LIBRARY_PARTS} parts (remove one first)` });
  s.kept.set('zzz', withId('zzz'));
  assert.deepEqual((await readLibrary(s)).dropped, [`more than ${MAX_LIBRARY_PARTS} parts`]);
});

// ------------------------------------------------------------------ the local server's store
let tmp;
before(async () => { tmp = await scratchEnv('silinx-part-library-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6394 the server\'s store: ~/.silinx/parts/<id>.silinx-part.json, its files only', async () => {
  const { libraryStore } = await import('../server/part-library.js');
  const s = libraryStore(), dir = path.join(process.env.SILINX_CONFIG_DIR, 'parts');
  assert.deepEqual(await s.list(), [], 'none yet: no folder');
  await addToLibrary(s, TEXT);
  assert.equal(fs.readFileSync(path.join(dir, 'maj3.silinx-part.json'), 'utf8'), TEXT);
  assert.deepEqual(fs.readdirSync(dir), ['maj3.silinx-part.json'], 'no temporary file left');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, 'maj3.silinx-part.json')).mode & 0o777, 0o600);
  // what is not a package's file: left out
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'x');
  fs.writeFileSync(path.join(dir, 'Big.silinx-part.json'), TEXT);
  fs.mkdirSync(path.join(dir, 'dir.silinx-part.json'));
  if (process.platform !== 'win32') fs.symlinkSync(path.join(dir, 'maj3.silinx-part.json'), path.join(dir, 'link.silinx-part.json'));
  fs.writeFileSync(path.join(dir, 'huge.silinx-part.json'), ' '.repeat(PART_LIMITS.bytes + 10));
  const r = await readLibrary(s);
  assert.deepEqual(r.parts.map((x) => x.part.id), ['maj3']);
  assert.deepEqual(r.dropped, ['huge: the part\'s file is over 64 KB']);
  await removeFromLibrary(s, 'maj3');
  assert.equal(fs.existsSync(path.join(dir, 'maj3.silinx-part.json')), false);
});
