// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A drawing whose part or symbol has a name of JavaScript's own objects as its type (#11419, found by the robustness audit,
// #11260): checked and made into HDL as one of any other unknown type, with the same messages, never an internal error.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { viewHdl } from '../core/view-hdl.js';
import { loadCircuitHdl } from '../core/circuit-hdl-lazy.js';
import { checkDrawing } from '../server/mcp-check.js';

const ROOT = path.join(import.meta.dirname, '..');
const NAMES = ['constructor', 'toString', 'hasOwnProperty', '__proto__'];
before(() => loadCircuitHdl());

// what is said of the drawing with its item `at` of `list` of the type `type`, the type's name taken out
async function said(file, list, at, type) {
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  doc[list][at].type = type;
  const text = v => JSON.stringify(v ?? null).replaceAll(type, 'TYPE').replaceAll(type.toUpperCase(), 'TYPE');
  const r = await checkDrawing(file, doc), h = viewHdl(file, JSON.stringify(doc));
  return { check: text([r?.errors, r?.warnings]), hdl: text([h?.errors, h?.text]) };
}

for (const [file, list] of [['examples/gates-fpga/src/gates.sch.json', 'symbols'], ['examples/adc-pmod/bench/bench.circ.json', 'parts']]) {
  test(`#11419 ${file}: a type constructor, toString, __proto__ is told as an unknown one`, async () => {
    const n = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'))[list].length;
    assert.ok(n > 1);
    for (let i = 0; i < Math.min(n, 4); i++) {
      const unknown = await said(file, list, i, 'nonsense');
      for (const name of NAMES) assert.deepEqual(await said(file, list, i, name), unknown, `${list}[${i}] ${name}`);
    }
  });
}
