// #12152: Stop Sharing with the editors' changes still waiting to be written on the owner's disk: written first, by the owner's page (its
// own modules, in the world of test/races/, its server slow). The MCP's: test/mcp-collab-stop.test.js.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from './races/search.mjs';
import { clock } from './races/env.mjs';
import { docFile } from '../core/collab-doc.js';

const WORD = 'the editor types these words, a key at a time';

/** An owner and an editor on src/a.vhd; the editor types WORD at the end of its first line: once the owner's page has it, `then(run, owner)`. */
async function typing(seed, then, { had = true } = {}) {
  const run = new Run(seed, [], {});
  try {
    await run.start();
    const ana = run.people.get('Ana').page, rui = run.people.get('Rui').page, ed = (await run.go(() => run.editorOn({ page: rui }, 'src/a.vhd'))).editor;
    await run.go(null, 2000);
    // (not open at the owner's, whose own editor would save it later; its server stopped before the first key)
    if (!had) { for (const d of [...ana.docs()]) await run.go(() => ana.m.documents.closeDoc(d)); run.world.down(ana, 60000); }
    let writes = 0;
    const write = run.world.ops.writeFile.bind(run.world.ops);
    run.world.ops.writeFile = (name, p, ...a) => { if (p === 'src/a.vhd') writes++; return write(name, p, ...a); };
    for (const [i, c] of [...WORD].entries()) { ed.type(4 + i, 4 + i, c); await run.go(null, 60); }
    const doc = ana.doc();
    while (!docFile(doc, 'src/a.vhd').includes(WORD)) await run.go(null, 50);
    await then(run, ana);
    await run.go(null, 60000);
    assert.equal((await run.world.disk())['src/a.vhd'].includes(WORD), had, 'the whole of it on the disk');
    assert.deepEqual(run.world.faults, []);
    return { writes, said: ana.said.filter(s => /^(WARNING|ERROR)/.test(s.text)).map(s => s.text.slice(0, 60)), all: ana.said.map(s => s.text) };
  } finally { run.world.close(); }
}
// (the folder behind for a while)
const LATE = 'WARNING: Sharing "lab": your editors\' last changes are not in the project\'s folder yet: keep this page open until this console says that they are.';
// (one warning: the project is no longer trusted, an editor changed it)
const UNTRUSTED = ['WARNING: Project "lab" was changed by an editor of its share'];

test('Stop Sharing: what an editor typed and the disk had not yet is written, the page asks before it is left; asked twice, ended once', async () => {
  const asks = page => { const e = new Event('beforeunload', { cancelable: true }); page.window.dispatchEvent(e); return e.defaultPrevented; };
  const r = await typing('stop', async (run, ana) => {
    const at = clock(), share = ana.m['collab-share'];
    assert.ok(!(await run.world.disk())['src/a.vhd'].includes(WORD), 'the disk is behind');
    assert.ok(asks(ana), 'left now, the browser asks');
    const one = share.stopSharing(), two = share.stopSharing();
    assert.equal(one, two);
    await run.go(() => one, 60000, 'Stop Sharing');
    assert.ok(clock() > at);
    assert.ok(!asks(ana), 'nothing waits');
    assert.equal(share.sharedLink(), null);
    assert.ok((await run.world.disk())['src/a.vhd'].includes(WORD), 'on the disk as it ends');
    assert.equal(ana.said.filter(s => /^Stopped sharing/.test(s.text)).length, 1);
  });
  assert.deepEqual(r.said, [...UNTRUSTED, LATE.slice(0, 60)]);   // (this seed's server takes seconds to answer)
});

test('shared on: the same, the keys that wait together written as one, the folder never behind for long', async () => {
  const r = await typing('on', async () => {});
  assert.deepEqual(r.said, UNTRUSTED);
  assert.ok(r.writes < WORD.length / 2, `${r.writes} writes for ${WORD.length} keys`);
});

test('the server not running for a while: said, the change written once it is back, and that said', async () => {
  const r = await typing('down', async (run, ana) => {
    run.world.down(ana, 12000);
    await run.go(null, 10000);
    assert.ok(ana.said.some(s => s.text === LATE), 'said');
    assert.ok(!(await run.world.disk())['src/a.vhd'].includes(WORD));
  });
  assert.deepEqual(r.said, [...UNTRUSTED, LATE.slice(0, 60)]);
  assert.equal(r.all.filter(x => x === LATE).length, 1);
  assert.equal(r.all.at(-1), 'Sharing "lab": all your editors\' changes are in the project\'s folder.');
});

test('Stop Sharing with the server not running: it ends, and what is not in the folder is said', async () => {
  const r = await typing('off', async (run, ana) => {
    await run.go(() => ana.m['collab-share'].stopSharing(), 20000, 'Stop Sharing');
    assert.equal(ana.m['collab-share'].sharedLink(), null);
  }, { had: false });
  assert.ok(r.all.includes('WARNING: Sharing "lab": your editors\' last changes of src/a.vhd are not in the project\'s folder: the Silinx server is not running. Your editors have them while their pages are open (Keep a Copy).'), r.all.slice(-4).join('\n'));
});
