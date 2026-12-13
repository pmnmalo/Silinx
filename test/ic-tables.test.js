// The sequential ICs' function tables (core/ic-tables.js, #8289): each table's pins the IC's, each row checked against the
// IC's own model by simulation (test/ic-table-model.js: random rows one after another, its outputs as the row gives them),
// every row met with a known state; every sequential IC has one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IC_TABLES } from '../core/ic-tables.js';
import { PARTS } from '../core/circuit-parts.js';
import { checkTable } from './ic-table-model.js';

const SEQUENTIAL = Object.values(PARTS).filter((d) => d.kind === 'ic' && (d.seq || (d.core && !d.msi))).map((d) => d.type);

test('every sequential IC has a function table', () => {
  assert.deepEqual(SEQUENTIAL.filter((t) => !IC_TABLES[t]), []);
  assert.deepEqual(Object.keys(IC_TABLES).filter((t) => !PARTS[t]), []);
});

for (const [type, t] of Object.entries(IC_TABLES)) {
  test(`${type}: each row as its model gives it`, () => {
    for (const r of t.rows) assert.equal(r.length, t.cols.length + t.outs.length, `${type} [${r.join(' ')}]`);
    const { errors, hits } = checkTable(PARTS[type], t);
    assert.deepEqual(errors.slice(0, 5), []);
    t.rows.forEach((r, k) => assert.ok(hits[k] >= 5, `${type} row ${k + 1} [${r.join(' ')}] met ${hits[k]} time(s) with a known state`));
  });
}

test('every table\'s section and note has its Portuguese translation (web/js/i18n-circuit.js)', async () => {
  const { CIRCUIT_PT } = await import('../web/js/i18n-circuit.js');
  const texts = Object.values(IC_TABLES).flatMap((t) => [...(t.section ? [t.section] : []), ...(t.notes ?? [])]);
  assert.deepEqual(texts.filter((x) => !CIRCUIT_PT[x]), []);
});
