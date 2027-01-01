// #12174: the owner renames the file in front, or makes one and opens it: its view may reach a follower's page before the file does. The
// page waits for it, says nothing, and shows it. The pages' own modules in the world of test/races/.
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Run } from './races/search.mjs';
import { renamePath } from '../core/file-rename.js';

// (web/js/rename.js renameSource, as a page does it)
const rename = async (p, from, to) => {
  const { closeTouched, reopenTouched } = p.page.m.rename, { pageStore, serialDrawings } = p.page.m['page-store'];
  let keep = null;
  await serialDrawings(() => renamePath(pageStore(), 'lab', from, to, { follow: true, before: async paths => { keep = await closeTouched(new Set(paths), new Map([[from, to]])); } }));
  await p.page.m.project.reloadProject(false);
  await reopenTouched(keep);
};

for (const [from, to] of [['src/a.vhd', 'src/b.vhd'], ['src/m.fsm.json', 'src/n.fsm.json']]) {
  test(`${from} renamed by the owner: every follower's page shows ${to}, no error said`, async () => {
    let n = 0;
    for (let i = 0; i < 12; i++) {
      const run = new Run(`r${i}`, [], {});
      try {
        await run.start();
        const ana = run.people.get('Ana');
        await run.go(() => ana.page.open(from), 20000); await run.go(null, 15000);
        // (those who follow: in the harness some have brought a file to the front on their own)
        const alone = p => p.page.said.some(s => s.text.startsWith('Browsing alone'));
        const following = [...run.people.values()].filter(p => p !== ana && !alone(p));
        n += following.length;
        await run.go(() => rename(ana, from, to), 60000); await run.go(null, 15000);
        for (const p of following) {
          assert.deepEqual(p.page.said.filter(s => /^(WARNING|ERROR)/.test(s.text)).map(s => s.text), [], `${p.name}, r${i}`);
          assert.ok(!alone(p), `${p.name} still follows, r${i}`);
          assert.ok(p.page.docs().some(d => d.path === to || String(d.id).endsWith(to)), `${p.name} has it open, r${i}`);
        }
      } finally { run.world.close(); }
    }
    assert.ok(n >= 12, `${n} followers`);
  });
}
