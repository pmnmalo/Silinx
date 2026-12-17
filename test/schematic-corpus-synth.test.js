// The schematic corpus's synthesis (#8819, test/schematic-corpus/): every committed schematic's VHDL through Yosys's
// open synthesis for the Spartan-3E, its status, its size (LUTs, flip-flops) and its exact warnings as
// test/schematic-corpus/expected.json records them (npm run test:schematics -- --stages load,synth --update). The fast
// stages are test/schematic-corpus.test.js's; the flow to a .bit runs in npm run test:schematics only (about 30 s a
// schematic: its four parts placed and routed). About 2½ minutes in all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runFast, runSynth, compareExpectations } from './schematic-corpus/lib.mjs';
import { loadItems } from './schematic-corpus/items.mjs';

const DIR = new URL('./schematic-corpus/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', DIR), 'utf8'));
const expected = JSON.parse(fs.readFileSync(new URL('expected.json', DIR), 'utf8'));
const items = loadItems(manifest);

test('every committed schematic has a synthesis expectation', () => {
  for (const it of items) assert.ok(expected[it.name]?.synth, `${it.name}: no synthesis expectation (npm run test:schematics -- --update)`);
});

for (const it of items) {
  test(`${it.name}: synth as expected (status, size and warnings)`, async () => {
    const { doc } = runFast(it, { stages: ['load'] });
    assert.ok(doc, `${it.name}: does not load`);
    const s = await runSynth(doc, it.uses, it.hdlUses, it.langs?.[0]);
    const r = { synth: s.synth, quality: s.quality, warnings: s.warnings.length ? { synth: s.warnings } : {} };
    assert.deepEqual(compareExpectations({ [it.name]: r }, expected, ['synth']), []);
    // (a schematic that does not synthesize has no size: compareExpectations compares two sizes only)
    if (!s.quality) assert.equal(expected[it.name].quality, null, it.name);
  });
}
