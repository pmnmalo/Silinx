// The translators against the simulator on random designs (#9760, test/corpus/writers-translate.mjs): a small fixed
// batch, and the proof that the comparison finds a fault. A long run with a new seed is the Nightly's; by hand:
// npm run test:writers -- translate --seed N --count M.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translate, checkTranslation } from './corpus/writers-translate.mjs';
import { verilogDesign, vlogHammerDesign, FAMILIES } from './corpus/writers-verilog-gen.mjs';
import { vhdlDesign } from './corpus/writers-vhdl-gen.mjs';
import { runWriter } from './corpus/writers-lib.mjs';

test('the designs: the same from a seed, both languages, with and without a clock, one output of VlogHammer\'s modules', () => {
  const all = [...Array(60).keys()].map(translate.design);
  assert.deepEqual(all.map((d) => d.text), [...Array(60).keys()].map((s) => translate.design(s).text));
  for (const lang of ['vhdl', 'verilog']) for (const clocked of [true, false]) assert.ok(all.some((d) => d.lang === lang && !!d.clock === clocked), `${lang}, ${clocked}`);
  FAMILIES.forEach((f, k) => assert.equal(vlogHammerDesign(k).text.match(/\boutput\b/g).length, 1, f));
  assert.match(verilogDesign(1).text, /^module t\(\n/);
  assert.match(vhdlDesign(1).text, /\nentity t is\n/);
});

test('a fixed batch: each translation gives its original\'s values, but for the known faults', { timeout: 300000 }, async () => {
  const r = await runWriter(translate, { seed: 1000, count: 60 });
  assert.deepEqual(r.results.filter((x) => x.status === 'fault' || x.status === 'invalid').map((x) => `seed ${x.seed}: ${x.reason}\n${x.reduced || x.text}`), []);
  assert.ok(r.tally.pass >= 15 && r.tally.refused <= 25, JSON.stringify(r.tally));
});

test('a fault put in the translation on purpose is found, both ways, and reduced', { timeout: 300000 }, async () => {
  const alter = (text) => text.replace(' + ', ' - ');
  const check = (d) => checkTranslation(d, { alter });
  for (const from of ['vhdl', 'verilog']) {
    // (designs whose translation is right as it is: the fault is the one put in)
    const seed = [...Array(300).keys()].find((s) => { const d = translate.design(s); return d.lang === from && / \+ .* \+ /s.test(d.text) && checkTranslation(d).status === 'pass' && check(d).status === 'fault'; });
    assert.ok(seed >= 0, `${from}: found`);
    const { results: [r] } = await runWriter(translate, { seed, count: 1, check, known: [] });
    assert.equal(r.status, 'fault');
    assert.match(r.reason, new RegExp(`^vector \\d+, y\\d*: [01x]+ in the ${from === 'vhdl' ? 'VHDL' : 'Verilog'}, [01x]+ in its translation$`));
    assert.ok(r.reduced.length < r.text.length, r.reduced);
  }
  // a translation that does not compile is a fault too, a design that is not legal the generator's
  const d = [...Array(50).keys()].map(translate.design).find((x) => checkTranslation(x).status === 'pass');
  assert.equal(checkTranslation(d, { alter: () => 'module t(' }).kind, 'compile');
  assert.equal(checkTranslation({ ...d, text: 'entity t is' }).status, 'invalid');
});
