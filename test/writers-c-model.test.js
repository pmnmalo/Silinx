// View C Model against the simulator on random designs (#9760, test/corpus/writers-c-model.mjs): a small fixed batch,
// and the proof that the comparison finds a fault. A long run with a new seed is the Nightly's; by hand:
// npm run test:writers -- c-model --seed N --count M.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cModel, checkCModel } from './corpus/writers-c-model.mjs';
import { runWriter } from './corpus/writers-lib.mjs';
import { noCC } from './c-helpers.js';

test('a fixed batch: each model gives the simulator\'s values, but for the known faults', { skip: noCC, timeout: 300000 }, async () => {
  const r = await runWriter(cModel, { seed: 1000, count: 16 });
  assert.deepEqual(r.results.filter((x) => x.status === 'fault' || x.status === 'invalid').map((x) => `seed ${x.seed}: ${x.reason}\n${x.reduced || x.text}`), []);
  assert.ok(r.tally.pass >= 10 && r.tally.refused <= 5, JSON.stringify(r.tally));
});

const design = (body) => ({ lang: 'verilog', path: 't.v', top: 't', clock: null, reset: null, text: `module t(input [7:0] a, input [7:0] b, output [8:0] y);\n  assign y = ${body};\nendmodule\n`, smaller: function* () { if (body !== 'a + b') yield design('a + b'); } });

test('a fault put in the model on purpose is found and reduced: a value, undefined behaviour, C that does not compile', { skip: noCC, timeout: 300000 }, async () => {
  const d = design('(a + b) ^ (a & 8\'h0f)');
  assert.equal(checkCModel(d).status, 'pass');
  const at = (text) => { const i = text.indexOf('typedef struct'); return [text.slice(0, i), text.slice(i)]; };
  const wrong = (text) => { const [head, model] = at(text); return head + model.replace(' + ', ' - '); };
  const { results: [r] } = await runWriter({ ...cModel, design: () => d }, { count: 1, known: [], check: (x) => checkCModel(x, { alter: wrong }) });
  assert.equal(r.status, 'fault');
  assert.match(r.reason, /^vector \d+, y: [01]{9} in the simulator, [01]{9} in the C$/);
  assert.match(r.reduced, /assign y = a \+ b;/);
  assert.equal(checkCModel(d, { alter: (t) => `${t}\nint wrong(void) { return none; }\n` }).kind, 'compile');
  if (process.platform !== 'win32') {
    const u = checkCModel(d, { alter: (t) => { const [head, model] = at(t); return head + model.replace(' + ', ' + (1 << (32 + (int)s->a)) + '); } });
    assert.equal(u.kind, 'undefined', u.reason);
    assert.match(u.reason, /shift exponent/);
  }
  assert.equal(checkCModel({ ...d, text: 'module t(' }).status, 'invalid');
});
