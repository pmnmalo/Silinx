// The submissions' similarity in a teacher's run (#9244): silinx grade --similarity (server/grade-cli.js, server/similarity.js)
// over a folder of submissions, a copy among them; its text, its JSON and its CSV, a file of its own; nothing of it in what
// a student may get (the report, the results' CSV, the annotations, the check, the student's copy); refused with --visible;
// silinx classroom grade --similarity, the issues without it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gradeCommand } from '../server/grade-cli.js';
import { classroomCommand } from '../server/classroom-cli.js';
import { gradeAll } from '../server/grade.js';
import { submissionFragments } from '../server/similarity.js';
import { textReport } from '../core/grade-report.js';
import { annotationsText } from '../core/grade-annotations.js';
import { solutions, renamed, laidOut } from './similarity-designs.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-similar-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const project = (dir, files) => { for (const [p, t] of Object.entries(files)) write(path.join(dir, p), t); write(path.join(dir, 'silinx.json'), JSON.stringify({ name: 'x', top: 'uart_tx', files: Object.keys(files).map(p => ({ path: p, lang: 'vhdl', role: 'design' })) })); return dir; };

const all = solutions('uart', 'vhd');
const COPY = laidOut(renamed(all['uart-2.vhd'], { shifter: 'arch', frame: 'word', left: 'n', wait_cnt: 'pause', send: 'p1' }), 'vhd');
const EXERCISE = write(path.join(tmp, 'uart.exercise.json'), JSON.stringify({ silinxExercise: 1, id: 'uart', title: { en: 'A transmitter' }, top: 'uart_tx',
  ports: [...['clk', 'rst', 'start'].map(name => ({ name, dir: 'in', width: 1 })), { name: 'data', dir: 'in', width: 8 }, { name: 'tx', dir: 'out', width: 1 }, { name: 'busy', dir: 'out', width: 1 }],
  tests: [{ id: 'rest', visible: true, points: 10, kind: 'vectors', clock: 'clk', vectors: 'rst start data | tx busy\n1 0 0 | - -\n1 0 0 | 1 0\n' }, { id: 'more', points: 10, kind: 'check', checks: [{ check: 'syntax' }] }] }));
const subs = path.join(tmp, 'subs');
for (const [name, text] of Object.entries({ ana: all['uart-1.vhd'], eva: all['uart-4.vhd'], rui: all['uart-2.vhd'], zoe: COPY })) project(path.join(subs, name), { 'src/tx.vhd': text });
write(path.join(subs, 'none/readme.txt'), 'nothing');
const PAIR = { a: 'rui', b: 'zoe', kind: 'VHDL', score: 100, files: [{ a: 'src/tx.vhd', b: 'src/tx.vhd', score: 100 }] };
const TEXT = `Similar submissions: a hint to look at, not a verdict (a common source, or work done together, gives the same)
  rui and zoe: 100% (VHDL)
      src/tx.vhd ~ src/tx.vhd (100%)
Not compared: none (no Silinx project (silinx.json not found))
`;
const run = async args => { let out = '', err = ''; const code = await gradeCommand(args, { out: t => { out += t; }, err: t => { err += t; } }); return { code, out, err }; };
const at = f => path.join(tmp, f), read = f => fs.readFileSync(at(f), 'utf8');

test('#9244 silinx grade --similarity: the copy found, its text, JSON and CSV; nothing of it in what a student may get', { timeout: 300000 }, async () => {
  const plain = await run([EXERCISE, subs, '--json', at('plain.json'), '--csv', at('plain.csv'), '--annotations', at('plain.txt')]);
  const r = await run([EXERCISE, subs, '--similarity', '--json', at('g.json'), '--csv', at('g.csv'), '--annotations', at('g.txt')]);
  assert.deepEqual([plain.err, r.err, plain.code, r.code], ['', '', 2, 2]);
  assert.equal(r.out, plain.out.replace(/(?=\d of 5 submission)/, TEXT));
  const { results, similarity } = JSON.parse(read('g.json'));
  assert.deepEqual(similarity, { threshold: 60, compared: 4, pairs: [PAIR], small: [], failed: [{ submission: 'none', reason: 'no Silinx project (silinx.json not found)' }] });
  assert.equal(read('g.similarity.csv'), 'submission,similar to,similarity (%),compared,files\nrui,zoe,100,VHDL,src/tx.vhd ~ src/tx.vhd (100%)\n');
  // the students': the same as without it, and no word of it
  assert.deepEqual(results, JSON.parse(read('plain.json')));
  assert.deepEqual([read('g.csv'), read('g.txt'), fs.existsSync(at('plain.similarity.csv'))], [read('plain.csv'), read('plain.txt'), false]);
  for (const x of results) for (const text of [textReport(x), textReport(x, { teacher: true }), annotationsText([x]), JSON.stringify(x)]) {
    assert.doesNotMatch(text, /[Ss]imilar|hint/);
    for (const other of ['ana', 'eva', 'rui', 'zoe']) if (other !== x.submission) assert.ok(!text.includes(other), `${x.submission}: ${other}`);
  }
  assert.equal((await run([EXERCISE, '--student-copy', at('copy.json')])).code, 0);
  assert.doesNotMatch(read('copy.json'), /[Ss]imilar/);
});

test('#9244 a student\'s run has none; --starter with it only, and a project; the starter given does not count', { timeout: 300000 }, async () => {
  assert.deepEqual(await run([EXERCISE, subs, '--visible', '--similarity']), { code: 1, out: '', err: 'the similarity is for the teacher\'s run of every test, not for one of the visible tests\n' });
  assert.deepEqual(await run([EXERCISE, subs, '--starter', subs]), { code: 1, out: '', err: 'silinx grade: --starter goes with --similarity\n' });
  assert.deepEqual(await run([EXERCISE, subs, '--similarity', '--starter', at('nowhere')]), { code: 1, out: '', err: 'the starter project nowhere: no such file or folder\n' });
  const v = await gradeAll(EXERCISE, [path.join(subs, 'rui')], { visible: true });
  assert.equal('similarity' in v, false);
  const starter = project(at('starter'), { 'src/tx.vhd': all['uart-2.vhd'] });
  const r = await gradeAll(EXERCISE, [path.join(subs, 'rui'), path.join(subs, 'zoe')], { similar: { starter } });
  assert.deepEqual(r.similarity, { threshold: 60, compared: 0, pairs: [], small: ['rui', 'zoe'], failed: [] });
});

test('#9244 a submission is read in a process of its own: one too slow, or not readable, is said and not compared', { timeout: 60000 }, async () => {
  const files = new Map([['src/a.vhd', all['uart-1.vhd']]]), project = { files: [] };
  assert.deepEqual(await submissionFragments({ name: 'x', project, files }, { memoryMb: 512, seconds: 0.001 }), { name: 'x', error: 'reading its design took more than 0.001 s' });
  assert.deepEqual(await submissionFragments({ name: 'x', error: 'no such file or folder' }), { name: 'x', error: 'no such file or folder' });
  assert.deepEqual((await submissionFragments({ name: 'x', project, files })).files.map(f => [f.path, f.kind]), [['src/a.vhd', 'VHDL']]);
});

test('#9244 silinx classroom grade: --starter with --similarity only', async () => {
  let err = '';
  const code = await classroomCommand(['grade', EXERCISE, '--org', 'o', '--assignment', 'a', '--out', at('o'), '--starter', subs], { out: () => {}, err: t => { err += t; } });
  assert.deepEqual([code, err], [1, 'silinx classroom grade: --starter goes with --similarity\n']);
});
