// The dictionaries loaded after start-up (#7555, web/js/i18n.js lateDictionaries: git's and Merge Contribution…'s, as the
// circuit editor's, #6596), merged where they were among the others: their patterns behind those of the modules merged
// after them (a shared project's, …) and ahead of those merged before (Verify Equivalence's, a design's link's), each block
// whole and in its order; their labels but those an earlier module translated. Off the start-up's bundle: git's and
// Merge's modules not imported by i18n.js itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { lateDictionaries, LOCALES } = await import('../web/js/i18n.js');
const { GIT_PT, GIT_PT_PATTERNS } = await import('../web/js/i18n-git.js');
const { MERGE_PT, MERGE_PT_PATTERNS } = await import('../web/js/i18n-merge.js');
const { COLLAB_PT_PATTERNS } = await import('../web/js/i18n-collab.js');
const { VERIFY_PT_PATTERNS } = await import('../web/js/i18n-verify.js');

test('#7555 git\'s and Merge Contribution\'s dictionaries: loaded after start-up, merged at their places', async () => {
  const src = fs.readFileSync(new URL('../web/js/i18n.js', import.meta.url), 'utf8');
  assert.ok(!/^import .*'\.\/i18n-(git|merge)\.js'/m.test(src), 'not imported at start-up');
  const pats = LOCALES.pt.patterns, at = (list) => pats.indexOf(list[0]);
  await lateDictionaries;
  // (each block whole, in its order)
  for (const list of [GIT_PT_PATTERNS, MERGE_PT_PATTERNS]) assert.deepEqual(pats.slice(at(list), at(list) + list.length), list);
  // (merged after them: ahead; before them: behind; Merge Contribution's after git's: ahead of it)
  assert.ok(at(COLLAB_PT_PATTERNS) < at(MERGE_PT_PATTERNS) && at(MERGE_PT_PATTERNS) < at(GIT_PT_PATTERNS) && at(GIT_PT_PATTERNS) < at(VERIFY_PT_PATTERNS));
  // (their labels: theirs, or an earlier module's)
  for (const [k, v] of [...Object.entries(GIT_PT), ...Object.entries(MERGE_PT)]) assert.ok(k in LOCALES.pt.strings, k);
  assert.equal(LOCALES.pt.strings[Object.keys(GIT_PT)[0]], Object.values(GIT_PT)[0]);
});

test('#7869 a change\'s state, (in conflict), git\'s, not a sub-circuit\'s device\'s place (#7716: (Arduino Uno, in U1))', async () => {
  await lateDictionaries;
  // (the first pattern that matches, as t() takes it)
  const pt = (s) => { const re = LOCALES.pt.patterns.find(([r]) => r.test(s)); return re ? s.replace(re[0], re[1]) : s; };
  assert.equal(pt('(in conflict)'), '(em conflito)');
  assert.equal(pt('(changed)'), '(alterado)');
  assert.equal(pt('(Arduino Uno, in U1)'), '(Arduino Uno, em U1)');
  assert.equal(pt('(in U1/U2)'), '(em U1/U2)');
});
