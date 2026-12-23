// The random comparisons of the writers (#9760, test/corpus/writers.mjs): what the three share, on designs made up here:
// the choices and their tree, the reduction, the known faults, a run's counts; the command; the Nightly's jobs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { draws, designOfDraws, smaller, reduce, runWriter, differ, vectors } from './corpus/writers-lib.mjs';
import { KNOWN_TRANSLATE, KNOWN_C_MODEL, KNOWN_HLS } from './corpus/writers-known.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// a small language: sums of letters and numbers
const sum = (d, depth) => d.span(() => (depth && d(3) ? `(${sum(d, depth - 1)} ${d.pick(['+', '-', '*'])} ${sum(d, depth - 1)})` : d.pick(['a', 'b', '1', '2'])));
const gen = (d) => ({ text: d.many(1, 4, () => sum(d, 4)).join('; ') });
const design = (seed) => designOfDraws(gen, { seed });
const LEGAL = /^[ab12+\-*(); ]+$/;

test('the choices: the same from a seed, and from their tree; any smaller tree gives a legal design', () => {
  assert.equal(design(5).text, design(5).text);
  assert.notEqual(design(5).text, design(6).text);
  for (let s = 0; s < 30; s++) {
    const d = draws({ seed: s }), text = gen(d).text;
    assert.equal(designOfDraws(gen, { tree: d.tree }).text, text, `seed ${s}: replayed`);
    for (const t of smaller(d.tree)) assert.match(designOfDraws(gen, { tree: t }).text, LEGAL);
  }
  assert.equal(designOfDraws(gen, { tree: [] }).text, 'a', 'no choices: the simplest design');
});

test('the reduction: the smallest design that fails the same way, not one that fails in another', async () => {
  const check = async (d) => (/\*/.test(d.text) ? { status: 'fault', kind: 'value' } : /-/.test(d.text) ? { status: 'fault', kind: 'compile' } : { status: 'pass' });
  const big = [...Array(50).keys()].map(design).find((d) => /\*/.test(d.text) && /-/.test(d.text) && d.text.length > 60);
  const { design: small, result, steps } = await reduce(big, await check(big), check);
  assert.equal(small.text, '(a * a)');
  assert.equal(result.kind, 'value');
  assert.ok(steps > 1);
  const none = await reduce(big, await check(big), check, 0);
  assert.equal(none.design.text, big.text, 'no step allowed: as it was');
});

test('a run: passes, refusals by their reason, known and new faults apart; a known fault that is corrected hides nothing', async () => {
  const times = { issue: 1, probe: { text: 'a * a' }, is: (d) => /\*/.test(d.text) };
  const check = (fixed) => async (d) => (/\*/.test(d.text) && !fixed ? { status: 'fault', kind: 'value', reason: 'other' } : /^b/.test(d.text) ? { status: 'refused', reason: `line ${d.text.length}: b` } : { status: 'pass' });
  const run = (o) => runWriter({ name: 'x', design, check: check(false), known: [times] }, { seed: 10, count: 40, ...o });
  const known = await run();
  assert.equal(known.tally.fault, 0);
  assert.ok(known.tally.known > 0 && known.tally.pass > 0 && known.tally.refused > 0);
  assert.equal(Object.values(known.tally).reduce((a, b) => a + b), 40);
  assert.deepEqual(known.refusals, [['line N: b', known.tally.refused]]);
  assert.ok(known.results.filter((r) => r.status === 'known').every((r) => r.issue === 1 && r.reduced === '(a * a)'));
  assert.deepEqual(known.gone, []);
  // the same faults with no entry for them; and with one whose own case passes
  assert.equal((await run({ known: [] })).tally.fault, known.tally.known);
  const stale = await run({ known: [{ ...times, probe: { text: 'a' } }] });
  assert.equal(stale.tally.fault, known.tally.known);
  assert.deepEqual(stale.gone.map((k) => k.issue), [1]);
  // a run starts again at any of its seeds
  const first = known.results.find((r) => r.status === 'known');
  assert.equal((await run({ seed: first.seed, count: 1 })).results[0].text, first.text);
});

test('the bits compared: only those the original has', () => {
  assert.ok(!differ('01xz', '0110') && !differ('01', '01'));
  assert.ok(differ('01', '00') && differ('01', '0x') && differ('01', '001'));
  const v = vectors([{ name: 'a', w: 40 }, { name: 'b', w: 1 }], 50, 3);
  assert.ok(v.every((x) => x.a >= 0n && x.a < 1n << 40n && (x.b === 0n || x.b === 1n)));
  assert.ok(v.some((x) => x.a === 0n) && v.some((x) => x.a === (1n << 40n) - 1n), 'the edges too');
  assert.deepEqual(v, vectors([{ name: 'a', w: 40 }, { name: 'b', w: 1 }], 50, 3));
});

test('the known faults: each with its issue once, a case and what tells it', () => {
  for (const list of [KNOWN_TRANSLATE, KNOWN_C_MODEL, KNOWN_HLS]) {
    assert.equal(new Set(list.map((k) => k.issue)).size, list.length);
    for (const k of list) assert.ok(Number.isInteger(k.issue) && k.probe.text && typeof k.is === 'function');
  }
});

test('the command: a run, its summary; a wrong one says how', () => {
  const run = (...a) => spawnSync(process.execPath, ['test/corpus/writers.mjs', ...a], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
  const ok = run('translate', '--seed', '11', '--count', '2');
  assert.match(ok.stdout, /^VHDL to Verilog and Verilog to VHDL: seeds 11 to 12, 2 designs: \d the same, \d refused \(\d+ %\), \d different.* \(\d+\.\d s\)$/m);
  assert.match(run('translate', '--seed', '11', '--show').stdout, /^library ieee;[\s\S]*end r;\n/);
  for (const a of [[], ['other'], ['hls', '--count', '0'], ['hls', '--seed', 'x']]) {
    const r = run(...a);
    assert.equal(r.status, 2, a.join(' '));
    assert.match(r.stderr, /^usage: node test\/corpus\/writers\.mjs translate\|synopsys\|c-model\|hls /);
  }
});

test('the Nightly: a job for each writer, a new seed every run, its failing designs kept, a failure an issue', () => {
  const yml = read('.github/workflows/nightly.yml');
  const job = yml.slice(yml.indexOf('\n  writers:\n'), yml.indexOf('\n  designs:\n'));
  for (const w of ['translate', 'synopsys', 'c-model', 'hls']) assert.match(job, new RegExp(`- writer: ${w}\\n +count: \\d+\\n`));
  assert.match(job, /run: npm run test:writers -- "\$WRITER" --seed \$\(\( RUN_NUMBER \* 10000 \)\) --count "\$COUNT" --out writers-failures\n/);
  assert.match(yml, /\n {4}needs: \[changes, [^\]]*\bwriters\b[^\]]*\]\n/, 'reported');
  assert.equal(JSON.parse(read('package.json')).scripts['test:writers'], 'node test/corpus/writers.mjs');
});
