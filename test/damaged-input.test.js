// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The readers given damaged files (#11260): HDL, constraints, drawings, ISE's schematics and projects, C for Silinx HLS, firmware and
// KiCad symbols of the repository, each changed at random by its seed. A reader says what is wrong or refuses the file: no JavaScript
// error, no endless run, no end of the memory. A new file of the repository changes which file a seed takes: a fault it finds is a
// real one, of a reader. A case is repeated alone with `node test/fixtures/damaged/read-kind.mjs KIND 1 SEED`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFile } from 'node:child_process';

const CHILD = path.join(import.meta.dirname, 'fixtures', 'damaged', 'read-kind.mjs');
const LIMIT = 120_000, MEMORY = 1024;   // (ms and MB for a kind's cases; about 10 s on a quiet computer)

const run = (kind, cases, seed) => new Promise(done => {
  execFile(process.execPath, [`--max-old-space-size=${MEMORY}`, CHILD, kind, String(cases), String(seed)], { timeout: LIMIT, killSignal: 'SIGKILL', maxBuffer: 1 << 26 },
    (e, stdout, stderr) => done(e ? { ended: `${e.killed ? `more than ${LIMIT} ms` : `ended ${e.signal ?? e.code}`}, at ${stderr.trim().split('\n').filter(l => /^\d+ \S+$/.test(l)).at(-1) ?? stderr.slice(-500)}` } : JSON.parse(stdout)));
});

for (const [kind, cases, seed] of [['hdl', 500, 1], ['constraints', 400, 10_001], ['drawing', 700, 20_001], ['ise', 300, 30_001], ['c', 250, 40_001], ['firmware', 400, 50_001]]) {
  test(`#11260 ${cases} damaged files, ${kind}: each read or refused with a message`, async () => {
    const r = await run(kind, cases, seed);
    assert.equal(r.ended, undefined);
    assert.deepEqual(r.faults, []);
    assert.equal(r.cases, cases);
  });
}
