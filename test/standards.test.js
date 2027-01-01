// The languages' standards, by small designs of our own (#11957, test/standards/): each one legal, which Silinx takes with
// the right values (GHDL's or Icarus's, compared when it was written), or illegal, which it refuses, beside its clause.
// What Silinx says of each is asserted whole: Check Syntax's errors and warnings, the simulation's warnings and messages, the
// errors and warnings of the synthesis's front end (not Yosys's, which is not run). What Silinx does wrong today is marked with its issue, "known #N": its
// correction takes the mark away. `node test/standards/update.mjs` writes what Silinx says now: read the difference.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, designsOf, saidOf, refused, rightNow } from './standards/lib.mjs';

for (const language of Object.keys(LANGUAGES)) {
  const all = designsOf(language), designs = all.filter((d) => !d.known), known = all.filter((d) => d.known);

  test(`#11957 ${language}: ${designs.length} designs, legal and illegal, each by its clause: what is said of each`, () => {
    const now = {}, then = {};
    for (const d of designs) {
      now[d.id] = saidOf(language, d.text, { synthesis: d.said.some((l) => l.startsWith('synth ')) });
      then[d.id] = d.said;
    }
    assert.deepEqual(now, then);
  });

  test(`#11957 ${language}: a legal design has no error, an illegal one has one`, () => {
    assert.equal(new Set(all.map((d) => d.id)).size, all.length, 'one id each');
    for (const d of designs) {
      const no = refused(d.said);
      if (d.kind === 'legal') assert.ok(!no, `${d.id}: ${d.said}`);
      else if (d.kind === 'illegal') assert.ok(no, `${d.id}: ${d.said}`);
      else assert.equal(d.kind, 'runtime', d.id);
    }
  });

  test(`#11957 ${language}: ${known.length} designs known to be wrong, each with its issue, still are`, () => {
    for (const d of known) assert.match(d.known, /^#\d+$/, d.id);
    const right = known.filter((d) => rightNow(d, saidOf(language, d.text, { synthesis: false }))).map((d) => `${d.id} (${d.known})`);
    assert.deepEqual(right, [], 'right now: take "| known #N" away in test/standards/, then run test/standards/update.mjs');
  });
}
