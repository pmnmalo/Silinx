// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// core/part-try.js (#8643): a part package's Check and Try it, the Part editor's and the MCP's: the draft's problems and
// a state machine's or a module's deeper check (core/part-package.js partProblem), Try it started (refused with Check's
// error), its steps, the levels' text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { draftProblems } from '../core/part-edit.js';
import { checkPart } from '../core/part-check.js';
import { partProblem } from '../core/part-package.js';
import { deepPartProblem, partCheck, partTryStart, partTryStep, levelsText } from '../core/part-try.js';

const fixture = (f) => JSON.parse(fs.readFileSync(new URL(`./fixtures/parts/${f}`, import.meta.url), 'utf8'));
const maj = fixture('maj3.silinx-part.json'), tog = fixture('toggle.silinx-part.json');
const hdl = (source) => ({ ...maj, id: 'majv', behaviour: { kind: 'hdl', delay: 20, language: 'verilog', module: 'majv', source } });

test('#8643 partCheck: the draft\'s problems, then a module\'s or a state machine\'s deeper check (partProblem\'s)', async () => {
  assert.deepEqual(await partCheck(maj), draftProblems(maj));
  assert.equal(await deepPartProblem(maj), null);   // (a table: no deeper check)
  assert.equal(await deepPartProblem(tog), partProblem(checkPart(tog)));
  assert.equal(await deepPartProblem(tog), null);
  const good = hdl('module majv(input A, input B, input C, output Y); assign Y = A & B | A & C | B & C; endmodule\n');
  assert.equal(await deepPartProblem(good), null);
  const bad = hdl('module majv(input A, input B, input C, output Y); assign Y = nope; endmodule\n');
  const why = partProblem(checkPart(bad));
  assert.ok(why);
  assert.equal(await deepPartProblem(bad), why);
  assert.deepEqual(await partCheck(bad), [...draftProblems(bad), { severity: 'error', message: why }]);
  // (a draft's error: no deeper check after it)
  const noName = { ...bad, pins: bad.pins.map((p) => (p.n === 5 ? { ...p, name: '' } : p)) };
  assert.deepEqual(await partCheck(noName), draftProblems(noName));
});

test('#8643 partTryStart and partTryStep: every input at 0, its outputs; refused with Check\'s error', async () => {
  const t = await partTryStart(maj, await partCheck(maj));
  assert.deepEqual(t.levels, { A: '0', B: '0', C: '0' });
  assert.deepEqual(partTryStep(t), { outs: { Y: '0' } });
  Object.assign(t.levels, { A: '1', C: '1' });
  assert.deepEqual(partTryStep(t), { outs: { Y: '1' } });
  assert.deepEqual(await partTryStart(maj, [{ severity: 'warning', message: 'w' }, { severity: 'error', message: 'no pin 5' }]), { error: 'it cannot be tried: no pin 5' });
  assert.deepEqual(partTryStep({ step: () => { throw new Error('over its budget'); }, levels: {} }), { error: 'it stopped: over its budget' });
  assert.equal(levelsText({ A: '1', B: '0' }), 'A=1  B=0');
  assert.equal(levelsText({}), 'none');
  assert.equal(levelsText(null, 'nenhum'), 'nenhum');
});
