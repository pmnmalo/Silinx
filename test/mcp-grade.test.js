// The MCP server's grade tool (server/mcp-grade.js, #3192, #2674): an exercise of a project checked, its ports taken
// from the project's top, run on the project itself (a student's run, its visible tests) and on submissions of the
// exchange folder (a teacher's: the CSV written there), the student's copy written; its wrong arguments; an exercise
// authored from the project (#3831: its reference the project's design, a vectors test's outputs filled from it); its
// Classroom template written to the exchange folder (#3841); the class's results read back (#3864);
// a run's submissions compared, the similar ones a hint for the teacher (#9244).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { COUNTER_V, VECTORS, counterExercise } from './grade-fixtures.mjs';
import { unlabelled } from './mcp-label.js';
import { solutions, renamed } from './similarity-designs.mjs';
import { resultsJson } from '../core/similarity.js';

let tmp, xchg;
before(async () => {
  tmp = fs.realpathSync(await scratchEnv('silinx-mcp-grade-'));
  xchg = path.join(tmp, 'exchange');
  fs.mkdirSync(xchg);
  process.env.SILINX_MCP_FOLDER = xchg;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

async function counterProject(name, text) {
  await ok('new_project', { name, board: 'basys2' });
  await ok('write_file', { project: name, path: 'basys2/src/counter4.v', text });
  await ok('set_top', { project: name, top: 'counter4' });
}

test('grade: an exercise checked, its ports from the top, run on the project (its visible tests), on submissions of the exchange folder (the CSV there), the student\'s copy', { timeout: 120000 }, async () => {
  await counterProject('c', COUNTER_V);
  // a teacher's exercise with no ports yet: its problems, then the ports from the top
  const ex = counterExercise();
  await ok('write_file', { project: 'c', path: 'counter4.exercise.json', text: JSON.stringify({ ...ex, ports: [] }) });
  const chk = await ok('grade', { project: 'c', action: 'check' });
  assert.equal(chk.text, 'counter4.exercise.json: "ports": a list of { "name", "dir": "in" | "out" | "inout", "width" }');
  const ports = await ok('grade', { project: 'c', action: 'ports' });
  assert.equal(ports.text, 'counter4.exercise.json: the top counter4, clk (in, 1), rst (in, 1), en (in, 1), q (out, 4)');
  assert.deepEqual(ports.data.ports, ex.ports);
  assert.deepEqual((await ok('grade', { project: 'c', action: 'check' })).data.problems, []);
  // the student's run: the visible tests on the project
  const vis = await ok('grade', { project: 'c', visible: true });
  assert.equal(vis.text, '4-bit counter (the visible tests)\nc: 30 / 30 points (Accepted), the visible tests\n  + count (Counting): AC Accepted, 30 / 30\n');
  assert.deepEqual(vis.data.results.map(r => [r.verdict, r.points, r.max]), [['AC', 30, 30]]);
  // (the exercise's tests, the submission's results: labelled, #4174; the checks above are the tool's own)
  assert.equal(vis.data.untrusted.content, 'the exercise\'s tests and the submissions\' names and results');
  assert.equal(ports.data.untrusted, undefined);
  const all = await ok('grade', { project: 'c', language: 'pt' });
  assert.deepEqual(all.data.results.map(r => [r.verdict, r.points, r.max]), [['AC', 100, 100]]);
  assert.match(all.text, /^Contador de 4 bits\nc: 100 \/ 100 pontos \(Aceite\)\n  \+ count \(.*\): AC Aceite, 30 \/ 30\n  \+ random: AC Aceite, 40 \/ 40 \[escondido\]\n/);
  // (#9726: the text alone in Portuguese, the results as in English)
  assert.deepEqual(all.data.results[0].verdictName, 'Accepted');
  assert.match((await ok('grade', { project: 'c', visible: true, language: 'pt' })).text, /^Contador de 4 bits \(os testes visíveis\)\nc: 30 \/ 30 pontos \(Aceite\), os testes visíveis\n/);
  // the teacher's run over the exchange folder's submissions: the CSV written there
  for (const [n, t] of [['ana', COUNTER_V], ['rui', COUNTER_V.replace("q + 4'd1", "q + 4'd2")]]) {
    fs.mkdirSync(path.join(xchg, 'subs', n, 'src'), { recursive: true });
    fs.writeFileSync(path.join(xchg, 'subs', n, 'src/counter4.v'), t);
    fs.writeFileSync(path.join(xchg, 'subs', n, 'silinx.json'), JSON.stringify({ name: n, top: 'counter4', files: [{ path: 'src/counter4.v', lang: 'verilog' }] }));
  }
  const many = await ok('grade', { project: 'c', submissions: ['subs'], csv: 'grades.csv' });
  assert.deepEqual(many.data.results.map(r => [r.submission, r.verdict, r.points]), [['ana', 'AC', 100], ['rui', 'WA', 0]]);
  assert.equal(fs.readFileSync(path.join(xchg, 'grades.csv'), 'utf8'), 'submission,points,max,verdict,count,count points,random,random points,bench,bench points\nana,100,100,AC,AC,30,AC,40,AC,30\nrui,0,100,WA,WA,0,WA,0,WA,0\n');
  assert.match(many.text, /\nCSV: .*grades\.csv$/);
  // (a CSV that exists is never replaced)
  assert.equal((await call('grade', { project: 'c', submissions: ['subs'], csv: 'grades.csv' })).text, 'grade: \'grades.csv\' exists: give another file');
  // the student's copy
  const copy = await ok('grade', { project: 'c', action: 'student_copy', file: 'student.exercise.json' });
  assert.deepEqual(copy.data.tests, ['count']);
  const sc = JSON.parse(fs.readFileSync(path.join(xchg, 'student.exercise.json'), 'utf8'));
  assert.equal('reference' in sc, false);
  assert.doesNotMatch(JSON.stringify(sc), /tb_counter4|"seed"/);
});

test('grade: a wrong submission\'s first difference; wrong arguments', { timeout: 120000 }, async () => {
  await counterProject('w', COUNTER_V.replace('else if (en) q', 'else q'));
  await ok('write_file', { project: 'w', path: 'counter4.exercise.json', text: JSON.stringify(counterExercise()) });
  const r = await ok('grade', { project: 'w', visible: true });
  assert.equal(r.text.split('\n').slice(1, 5).join('\n'), 'w: 0 / 30 points (Wrong Answer), the visible tests\n  WARNING: "basys2/src/counter4.v" Line 1: Input <en> is never used.\n  - count (Counting): WA Wrong Answer, 0 / 30\n      cycle 3 (vectors line 6): q is 0011, expected 0010');
  const err = async (args, text) => { const x = await call('grade', args); assert.deepEqual([x.isError, x.text], [true, text]); };
  await err({ project: 'nope' }, 'grade: no project \'nope\' in the workspace');
  await err({ project: 'w', action: 'fly' }, 'grade: action: one of run, check, ports, reference, expected, student_copy, template, results, new');
  await err({ project: 'w', exercise: 'x.json' }, 'grade: exercise: \'x.json\' is not a .exercise.json');
  await err({ project: 'w', action: 'student_copy' }, 'grade: file: the new file of the exchange folder for the student\'s copy');
  await err({ project: 'w', submissions: ['../../etc'] }, `grade: submissions: '../../etc' is outside the exchange folder (SILINX_MCP_FOLDER sets another)`);
  await ok('write_file', { project: 'w', path: 'other.exercise.json', text: '{}' });
  await err({ project: 'w' }, 'grade: exercise: the project \'w\' has 2 exercises (counter4.exercise.json, other.exercise.json): give one');
  const bad = await ok('grade', { project: 'w', exercise: 'other.exercise.json', action: 'check' });
  assert.match(bad.text, /^other\.exercise\.json: "silinxExercise": 1 expected\n/);
});

test('#3217 grade: an equivalence test on the project, proved; the student\'s copy leaves it out', { timeout: 120000 }, async () => {
  await counterProject('eqv', COUNTER_V);
  const ex = counterExercise();
  ex.tests = [{ id: 'same', visible: true, points: 20, kind: 'equivalence', depth: 10 }];
  await ok('write_file', { project: 'eqv', path: 'counter4.exercise.json', text: JSON.stringify(ex) });
  const r = await ok('grade', { project: 'eqv' });
  assert.equal(r.text, '4-bit counter\neqv: 20 / 20 points (Accepted)\n  + same: AC Accepted, 20 / 20\n      equivalent to the reference for every input sequence (proved signal by signal by induction, the signals matched by name)\n');
  const copy = await ok('grade', { project: 'eqv', action: 'student_copy', file: 'eqv-student.exercise.json' });
  assert.deepEqual(copy.data.tests, []);
});

test('#3831 grade reference and expected: the exercise\'s reference the project\'s design, a vectors test\'s outputs filled from it (in the exercise, in its file)', { timeout: 120000 }, async () => {
  await counterProject('teach', COUNTER_V);
  await ok('grade', { project: 'teach', action: 'new' });
  const ref = await ok('grade', { project: 'teach', action: 'reference' });
  assert.equal(ref.text, 'counter4.exercise.json: the reference, the project\'s design: basys2/src/counter4.v');
  const read = async () => JSON.parse((await ok('read_file', { project: 'teach', path: 'counter4.exercise.json' })).text);
  assert.deepEqual((await read()).reference, { files: [{ path: 'basys2/src/counter4.v', file: 'basys2/src/counter4.v' }] });
  // the teacher writes the inputs only
  const ex = await read();
  ex.tests[0].vectors = 'rst en | q\n1 0\n0 1\n0 1\n0 0\n';
  ex.tests.push({ id: 'more', visible: true, points: 5, kind: 'vectors', clock: 'clk', file: 'tests/more.vec' });
  await ok('write_file', { project: 'teach', path: 'counter4.exercise.json', text: JSON.stringify(ex) });
  await ok('write_file', { project: 'teach', path: 'tests/more.vec', text: 'rst en | q\n1 1 | 0x0\n0 1\n' });
  const exp = await ok('grade', { project: 'teach', action: 'expected', test: 'vectors' });
  assert.equal(exp.text, 'counter4.exercise.json: test vectors, the expected outputs of its 4 row(s) from the reference\nrst en | q\n1 0 | 0\n0 1 | 1\n0 1 | 2\n0 0 | 2\n');
  assert.equal((await read()).tests[0].vectors, 'rst en | q\n1 0 | 0\n0 1 | 1\n0 1 | 2\n0 0 | 2\n');
  const more = await ok('grade', { project: 'teach', action: 'expected', test: 'more' });
  assert.equal(more.data.file, 'tests/more.vec');
  assert.equal((await ok('read_file', { project: 'teach', path: 'tests/more.vec' })).text, 'rst en | q\n1 1 | 0x0\n0 1 | 0x1\n');
  // the exercise then graded on the project: every test Accepted, no warning
  const run = await ok('grade', { project: 'teach' });
  assert.equal(run.text, 'counter4\nteach: 15 / 15 points (Accepted)\n  + vectors (Vectors): AC Accepted, 10 / 10\n  + more: AC Accepted, 5 / 5\n');
  // its wrong arguments
  const err = async (args, text) => { const x = await call('grade', args); assert.deepEqual([x.isError, x.text], [true, text]); };
  await err({ project: 'teach', action: 'expected' }, 'grade: test: counter4.exercise.json has 2 vectors tests (vectors, more): give one');
  await err({ project: 'teach', action: 'expected', test: 'nope' }, 'grade: test: \'nope\' is not a vectors test of counter4.exercise.json (vectors, more)');
  await ok('write_file', { project: 'teach', path: 'counter4.exercise.json', text: JSON.stringify({ ...ex, reference: undefined }) });
  await err({ project: 'teach', action: 'expected', test: 'vectors' }, 'grade: test vectors: the exercise has no reference design (Reference from the Project makes it of the project\'s)');
  await ok('write_file', { project: 'teach', path: 'basys2/src/counter4.v', text: 'module counter4(' });
  await ok('grade', { project: 'teach', action: 'reference' });
  await err({ project: 'teach', action: 'expected', test: 'vectors' }, 'grade: test vectors: the reference: "basys2/src/counter4.v" Line 1: expected identifier but found \'eof\'\ntest vectors: the reference: "" Line 1: top module \'counter4\' not found');
});

test('#3841 grade template: the Classroom template in a new folder of the exchange folder, its starter from the statement in the project\'s language; graded as the workflow grades it', { timeout: 120000 }, async () => {
  await counterProject('tpl', COUNTER_V);
  const ex = counterExercise();
  ex.tests[0] = { ...ex.tests[0], vectors: undefined, file: 'tests/count.vec' };
  await ok('write_file', { project: 'tpl', path: 'counter4.exercise.json', text: JSON.stringify(ex) });
  await ok('write_file', { project: 'tpl', path: 'tests/count.vec', text: VECTORS });
  const r = await ok('grade', { project: 'tpl', action: 'template', folder: 'tpl-template' });
  const dir = path.join(xchg, 'tpl-template');
  assert.equal(r.text, `<exchange folder>/tpl-template: the template of counter4.exercise.json (7 files: the starter project in VHDL, the visible tests, README.md, the workflow)`);
  assert.deepEqual(r.data.files, ['silinx.json', 'src/counter4.vhd', 'tests/count.vec', 'counter4.exercise.json', 'README.md', '.gitignore', '.github/workflows/silinx-grade.yml']);
  assert.equal(fs.readFileSync(path.join(dir, 'tests/count.vec'), 'utf8'), VECTORS);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')).board, 'basys2');
  assert.doesNotMatch(fs.readdirSync(dir, { recursive: true }).map(f => fs.statSync(path.join(dir, f)).isFile() ? fs.readFileSync(path.join(dir, f), 'utf8') : '').join('\n'), /tb_counter4|"seed"|"reference"/);
  // (the workflow's run on the template: the starter's visible test a Wrong Answer, no Compile Error)
  const { gradeAll } = await import('../server/grade.js');
  const g = await gradeAll(path.join(dir, 'counter4.exercise.json'), [dir], { visible: true, expand: false });
  assert.deepEqual(g.results.map(x => [x.verdict, x.tests.map(t => t.verdict)]), [['WA', ['WA']]]);
  // Verilog asked; the wrong arguments
  const v = await ok('grade', { project: 'tpl', action: 'template', folder: 'tpl-v', starter_language: 'verilog' });
  assert.ok(v.data.files.includes('src/counter4.v'));
  const err = async (args, text) => { const x = await call('grade', args); assert.deepEqual([x.isError, x.text], [true, text]); };
  await err({ project: 'tpl', action: 'template' }, 'grade: folder: the new folder of the exchange folder for the template');
  await err({ project: 'tpl', action: 'template', folder: 'tpl-template' }, 'grade: \'tpl-template\' is not a new folder: give another');
  await err({ project: 'tpl', action: 'template', folder: '../x' }, `grade: folder: '../x' is outside the exchange folder (SILINX_MCP_FOLDER sets another)`);
});

test('#3864 grade results: a teacher\'s run\'s results summed up per test and per student, the exercise\'s titles; the CSV; a file that is not results', { timeout: 120000 }, async () => {
  await counterProject('cls', COUNTER_V);
  await ok('write_file', { project: 'cls', path: 'counter4.exercise.json', text: JSON.stringify(counterExercise()) });
  for (const [n, t] of [['ana', COUNTER_V], ['rui', COUNTER_V.replace('else if (en) q', 'else q')]]) {
    fs.mkdirSync(path.join(xchg, 'class', n, 'src'), { recursive: true });
    fs.writeFileSync(path.join(xchg, 'class', n, 'src/counter4.v'), t);
    fs.writeFileSync(path.join(xchg, 'class', n, 'silinx.json'), JSON.stringify({ name: n, top: 'counter4', files: [{ path: 'src/counter4.v', lang: 'verilog' }] }));
  }
  const run = await ok('grade', { project: 'cls', submissions: ['class'] });
  fs.writeFileSync(path.join(xchg, 'class.grades.json'), JSON.stringify(run.data.results, null, 2));
  const r = await ok('grade', { project: 'cls', action: 'results', file: 'class.grades.json', csv: 'class.csv' });
  assert.equal(r.text, `4-bit counter: 2 student(s), 1 Accepted, mean 65 / 100 points
The tests, the weakest first:
  count (Counting): 1 / 2 Accepted (50%), most often WA Wrong Answer (1)
  random: 1 / 2 Accepted (50%), most often WA Wrong Answer (1) [hidden]
  bench: 2 / 2 Accepted (100%) [hidden]
The students:
  ana: 100 / 100 (AC) count=AC random=AC bench=AC
  rui: 30 / 100 (WA) count=WA random=WA bench=AC
CSV: <exchange folder>/class.csv
`);
  assert.equal(r.data.summary.count, 2);
  assert.equal(fs.readFileSync(path.join(xchg, 'class.csv'), 'utf8'), 'submission,points,max,verdict,count,count points,random,random points,bench,bench points\nana,100,100,AC,AC,30,AC,40,AC,30\nrui,30,100,WA,WA,0,WA,0,AC,30\n');
  const err = async (args, text) => { const x = await call('grade', args); assert.deepEqual([x.isError, x.text], [true, text]); };
  await err({ project: 'cls', action: 'results' }, 'grade: file: a results file of the exchange folder (silinx grade --json, silinx classroom grade --json)');
  await err({ project: 'cls', action: 'results', file: 'none.json' }, 'grade: file: no file \'none.json\' in the exchange folder');
  fs.writeFileSync(path.join(xchg, 'bad.json'), '{"a": 1}');
  await err({ project: 'cls', action: 'results', file: 'bad.json' }, 'grade: bad.json: not a list of results (silinx grade --json writes one)');
});

test('#9244 grade run similarity: the similar submissions said in the text\'s language, with their CSV; results reads them back; not with visible, nor on the project alone', { timeout: 120000 }, async () => {
  await counterProject('sim', COUNTER_V);
  const ex = { silinxExercise: 1, id: 'watch', title: { en: 'A stopwatch', pt: 'Um cronómetro' }, top: 'watch', ports: [...['clk', 'rst', 'run', 'clear'].map(name => ({ name, dir: 'in', width: 1 })), { name: 'bcd', dir: 'out', width: 16 }],
    tests: [{ id: 'syntax', points: 10, visible: true, kind: 'check', checks: [{ check: 'syntax' }] }] };
  await ok('write_file', { project: 'sim', path: 'watch.exercise.json', text: JSON.stringify(ex) });
  const w = solutions('watch', 'v');
  const put = (n, text) => { fs.mkdirSync(path.join(xchg, n, 'src'), { recursive: true }); fs.writeFileSync(path.join(xchg, n, 'src/w.v'), text); fs.writeFileSync(path.join(xchg, n, 'silinx.json'), JSON.stringify({ name: 'w', top: 'watch', files: [{ path: 'src/w.v', lang: 'verilog' }] })); };
  put('alike/ana', w['watch-4.v']); put('alike/eva', w['watch-2.v']); put('alike/rui', renamed(w['watch-4.v'], { now: 'time_q', next: 'time_d', ticks: 'n' })); put('given', w['watch-4.v']);
  const said = `Submissões parecidas: uma pista para ver, não um veredicto (uma fonte comum, ou trabalho feito em conjunto, dá o mesmo)
  ana e rui: 100% (Verilog)
      src/w.v ~ src/w.v (100%)
`;
  const run = await ok('grade', { project: 'sim', submissions: ['alike'], similarity: true, csv: 'alike.csv', language: 'pt' });
  assert.ok(run.text.endsWith(`${said}\nCSV: <exchange folder>/alike.csv\nCSV: <exchange folder>/alike.similarity.csv`), run.text);
  const similarity = { threshold: 60, compared: 3, pairs: [{ a: 'ana', b: 'rui', kind: 'Verilog', score: 100, files: [{ a: 'src/w.v', b: 'src/w.v', score: 100 }] }], small: [], failed: [] };
  assert.deepEqual(run.data.similarity, similarity);
  assert.equal(fs.readFileSync(path.join(xchg, 'alike.similarity.csv'), 'utf8'), 'submission,similar to,similarity (%),compared,files\nana,rui,100,Verilog,src/w.v ~ src/w.v (100%)\n');
  assert.doesNotMatch(fs.readFileSync(path.join(xchg, 'alike.csv'), 'utf8'), /similar/);
  // the results' file read back: the same said
  fs.writeFileSync(path.join(xchg, 'alike.grades.json'), resultsJson(run.data.results, run.data.similarity));
  const r = await ok('grade', { project: 'sim', action: 'results', file: 'alike.grades.json', csv: 'again.csv', language: 'pt' });
  assert.ok(r.text.endsWith(`${said}CSV: <exchange folder>/again.csv\nCSV: <exchange folder>/again.similarity.csv\n`), r.text);
  assert.deepEqual(r.data.similarity, similarity);
  // (the project they started from: what is its own is no one's)
  const st = await ok('grade', { project: 'sim', submissions: ['alike'], similarity: true, starter: 'given' });
  assert.deepEqual([st.data.similarity.pairs, st.data.similarity.small], [[], ['ana', 'rui']]);
  // none unless asked for
  const plain = await ok('grade', { project: 'sim', submissions: ['alike'] });
  assert.equal('similarity' in plain.data, false);
  assert.doesNotMatch(plain.text, /[Ss]imilar/);
  const err = async (args, text) => { const x = await call('grade', { project: 'sim', ...args }); assert.deepEqual([x.isError, x.text], [true, text]); };
  await err({ submissions: ['alike'], similarity: true, visible: true }, 'grade: the similarity is for the teacher\'s run of every test, not for one of the visible tests');
  await err({ similarity: true }, 'grade: similarity: give the submissions to compare');
  await err({ submissions: ['alike'], starter: 'given' }, 'grade: starter: goes with similarity');
});

test('grade template, student_copy and csv: the template\'s project untrusted, its visible tests\' files none of the starter\'s; a new file of its kind only, never a hidden one nor one of the workspace', { timeout: 120000 }, async () => {
  await counterProject('tq', COUNTER_V);
  const ex = counterExercise();
  ex.tests[0] = { ...ex.tests[0], vectors: undefined, file: 'tests/count.vec' };
  await ok('write_file', { project: 'tq', path: 'counter4.exercise.json', text: JSON.stringify(ex) });
  await ok('write_file', { project: 'tq', path: 'tests/count.vec', text: VECTORS });
  // the template's project made through the MCP server: untrusted, as new_project's (#2981)
  await ok('grade', { project: 'tq', action: 'template', folder: 'tq-template' });
  const pj = JSON.parse(fs.readFileSync(path.join(xchg, 'tq-template', 'silinx.json'), 'utf8'));
  assert.deepEqual([pj.trusted, pj.madeBy], [false, 'mcp']);
  const err = async (args, text) => { const x = await call('grade', args); assert.deepEqual([x.isError, x.text], [true, text]); };
  // a visible test's file that is the starter project's top, or its description: no template
  for (const [file, rel] of [['src/counter4.v', 'src/counter4.vhd'], ['tests/count.vec', 'silinx.json'], ['tests/count.vec', 'src/../.env']]) {
    await ok('write_file', { project: 'tq', path: 'counter4.exercise.json', text: JSON.stringify({ ...ex, tests: [ex.tests[0], { ...ex.tests[2], visible: true, files: [{ path: 'tb/tb.v', file: rel }] }] }) });
    if (rel !== 'src/../.env') await ok('write_file', { project: 'tq', path: rel === 'silinx.json' ? 'tests/x.vec' : rel, text: `-- ${file}\n` });
    const x = await call('grade', { project: 'tq', action: 'template', folder: `tq-${rel.length}` });
    assert.equal(x.isError, true);
    assert.match(x.text, rel === 'src/../.env' ? /^grade: / : new RegExp(`^grade: a visible test's file, ${rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, is not one a template takes \\(the starter project's, a hidden one or build/'s\\): give it another name$`));
    assert.equal(fs.existsSync(path.join(xchg, `tq-${rel.length}`)), false);
  }
  await ok('write_file', { project: 'tq', path: 'counter4.exercise.json', text: JSON.stringify(ex) });
  // a new file of its own kind: the student's copy a .json, the results a .csv; never a hidden one
  await err({ project: 'tq', action: 'student_copy', file: '.zshenv' }, 'grade: file: \'.zshenv\' is a hidden file or folder (\'.zshenv\'), which no tool reads nor writes');
  await err({ project: 'tq', action: 'student_copy', file: 'sub/.config/x.json' }, 'grade: file: \'sub/.config/x.json\' is a hidden file or folder (\'.config\'), which no tool reads nor writes');
  await err({ project: 'tq', action: 'student_copy', file: 'copy.sh' }, 'grade: file: \'copy.sh\' is not a .json (the student\'s .exercise.json)');
  await err({ project: 'tq', action: 'run', visible: true, csv: 'r.command' }, 'grade: csv: \'r.command\' is not a .csv');
  assert.deepEqual(['.zshenv', 'sub', 'copy.sh', 'r.command'].filter(f => fs.existsSync(path.join(xchg, f))), []);
  // an exchange folder that holds the workspace and the configuration folder (the home folder): neither is written
  const was = process.env.SILINX_MCP_FOLDER;
  process.env.SILINX_MCP_FOLDER = tmp;
  try {
    await err({ project: 'tq', action: 'template', folder: 'ws/pwn' }, 'grade: folder: \'ws/pwn\' is in the workspace, not in the exchange folder: give a path of the exchange folder outside it');
    await err({ project: 'tq', action: 'student_copy', file: 'cfg/x.json' }, 'grade: file: \'cfg/x.json\' is in Silinx\'s configuration folder, not in the exchange folder: give a path of the exchange folder outside it');
    assert.equal(fs.existsSync(path.join(tmp, 'ws', 'pwn')), false);
    // one inside the workspace: none of its paths
    fs.mkdirSync(path.join(tmp, 'ws', 'inbox'), { recursive: true });
    process.env.SILINX_MCP_FOLDER = path.join(tmp, 'ws', 'inbox');
    await err({ project: 'tq', action: 'template', folder: 'pwn' }, 'grade: folder: \'pwn\' is in the workspace, not in the exchange folder: set SILINX_MCP_FOLDER to a folder outside it');
  } finally { process.env.SILINX_MCP_FOLDER = was; fs.rmSync(path.join(tmp, 'ws', 'inbox'), { recursive: true, force: true }); }
});

test('#7894 grade: a program\'s exercise made of the project, checked, run (right, then wrong); what a module\'s exercise alone has refused; a board not graded', { timeout: 200000 }, async () => {
  await ok('new_project', { name: 'lamp', board: 'arduino-uno' });
  const made = await ok('grade', { project: 'lamp', action: 'new' });
  assert.equal(made.text, 'uno.exercise.json: a new exercise of uno\'s program (arduino-uno), a first visible test to fill in.');
  assert.deepEqual(made.data.program, { board: 'arduino-uno' });
  assert.equal((await ok('grade', { project: 'lamp', action: 'check' })).text, 'uno.exercise.json: test 1: "expect": what the run must show, a list of { "pin", "value", "at_ms" } or { "text", "at_ms" }');
  const ex = JSON.parse((await ok('read_file', { project: 'lamp', path: 'uno.exercise.json' })).text);
  const program = level => `void setup() { pinMode(13, OUTPUT); digitalWrite(13, ${level}); }\nvoid loop() { }\n`;
  ex.tests[0] = { ...ex.tests[0], ms: 50, expect: [{ pin: 'D13', value: 1 }] };
  await ok('write_file', { project: 'lamp', path: 'uno.exercise.json', text: JSON.stringify(ex) });
  assert.equal((await ok('grade', { project: 'lamp', action: 'check' })).text, 'uno.exercise.json: no problem (1 test(s), 1 visible)');
  await ok('write_file', { project: 'lamp', path: 'uno/lamp.ino', text: program('HIGH') });
  assert.equal((await ok('grade', { project: 'lamp' })).text, 'uno\nlamp: 10 / 10 points (Accepted)\n  + run (Run): AC Accepted, 10 / 10\n');
  await ok('write_file', { project: 'lamp', path: 'uno/lamp.ino', text: program('LOW') });
  assert.equal((await ok('grade', { project: 'lamp' })).text, 'uno\nlamp: 0 / 10 points (Wrong Answer)\n  - run (Run): WA Wrong Answer, 0 / 10\n      at 50 ms: D13 is 0, expected 1\n');
  const err = async (args, text) => { const x = await call('grade', args); assert.deepEqual([x.isError, x.text], [true, text]); };
  for (const action of ['ports', 'reference']) await err({ project: 'lamp', action }, 'grade: the exercise grades a program: it has no ports, no vectors and no reference design');
  // Expected from the Reference: the run test's levels those of the project's program (D13 low now), its texts kept
  ex.tests[0].expect = [{ pin: 'D13', value: 1, at_ms: 40 }, { pin: 'D7' }, { text: 'ON' }];
  await ok('write_file', { project: 'lamp', path: 'uno.exercise.json', text: JSON.stringify(ex) });
  const filled = await ok('grade', { project: 'lamp', action: 'expected' });
  assert.equal(filled.text, 'uno.exercise.json: test run, the expected levels of its 2 pin check(s) from the project\'s program\nWARNING: test run: the project\'s program: at 50 ms: the serial port has not sent "ON" (it has sent nothing)\n40 D13 0\n- D7 z\n- "ON"');
  const want = [{ pin: 'D13', value: 0, at_ms: 40 }, { pin: 'D7', value: 'z' }, { text: 'ON' }];
  assert.deepEqual([filled.data.pins, filled.data.expect], [2, want]);
  assert.deepEqual(JSON.parse((await ok('read_file', { project: 'lamp', path: 'uno.exercise.json' })).text), { ...ex, tests: [{ ...ex.tests[0], expect: want }] });
  await err({ project: 'lamp', action: 'expected', test: 'other' }, "grade: test: 'other' is not a run test of uno.exercise.json (run)");
  await ok('write_file', { project: 'lamp', path: 'uno.exercise.json', text: JSON.stringify({ ...ex, tests: [ex.tests[0], { ...ex.tests[0], id: 'two' }] }) });
  await err({ project: 'lamp', action: 'expected' }, 'grade: test: uno.exercise.json has 2 run tests (run, two): give one');
  await ok('write_file', { project: 'lamp', path: 'uno.exercise.json', text: JSON.stringify({ ...ex, tests: [{ ...ex.tests[0], expect: want }] }) });
  const tpl = await ok('grade', { project: 'lamp', action: 'template', folder: 'lamp-template' });
  assert.match(fs.readFileSync(path.join(xchg, 'lamp-template/.github/workflows/silinx-grade.yml'), 'utf8'), /path: \|\n {12}~\/\.silinx\/avr-gcc\n {10}key: silinx-\$\{\{ env\.SILINX_VERSION \}\}-arduino-uno\n/);
  assert.match(tpl.text, /: the template of uno\.exercise\.json \(7 files: the starter project for the Arduino Uno, the visible tests, README\.md, the workflow\)$/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(xchg, 'lamp-template/silinx.json'), 'utf8')).trusted, false);
  // (another processor's: its board's)
  await ok('new_project', { name: 'pic', board: 'explorer-1632' });
  assert.deepEqual((await ok('grade', { project: 'pic', action: 'new' })).data.program, { board: 'explorer-1632' });
  // (a Pico's on CircuitPython, #9996: its firmware the exercise's)
  await ok('new_project', { name: 'cp', board: 'pico', runtime: 'circuitpython' });
  assert.deepEqual((await ok('grade', { project: 'cp', action: 'new' })).data.program, { board: 'pico', runtime: 'circuitpython' });
  const cp = JSON.parse((await ok('read_file', { project: 'cp', path: 'pico.exercise.json' })).text);
  cp.tests[0] = { ...cp.tests[0], ms: 400, expect: [{ text: 'on' }] };
  await ok('write_file', { project: 'cp', path: 'pico.exercise.json', text: JSON.stringify(cp) });
  await ok('write_file', { project: 'cp', path: 'pico/code.py', text: 'print("on")\n' });
  assert.equal((await ok('grade', { project: 'cp' })).text, 'pico\ncp: 10 / 10 points (Accepted)\n  + run (Run): AC Accepted, 10 / 10\n');
});

test('#9996 grade: a Zynq\'s exercise made of the project, its levels filled from it, run', { timeout: 200000 }, async () => {
  await ok('new_project_from_example', { name: 'zy', example: 'uart-zynq' });
  const made = await ok('grade', { project: 'zy', action: 'new' }), rel = 'bench.exercise.json';
  assert.deepEqual([made.text, made.data.bench], [`${rel}: a new exercise of the project's bench (zybo (zybo-z7)), a first visible test to fill in.`, { devices: [{ id: 'zybo', board: 'zybo-z7' }] }]);
  const ex = JSON.parse((await ok('read_file', { project: 'zy', path: rel })).text);
  assert.equal(ex.tests[0].ms, 20);
  ex.tests[0] = { ...ex.tests[0], ms: 2, expect: [{ terminal: 'term', text: 'Hello' }, { node: 'zybo', pin: 'LD4' }] };
  await ok('write_file', { project: 'zy', path: rel, text: JSON.stringify(ex) });
  const filled = await ok('grade', { project: 'zy', action: 'expected' });
  assert.deepEqual([filled.data.pins, filled.data.expect.map(e => e.pin ?? e.text)], [1, ['Hello', 'LD4']]);
  assert.equal((await ok('grade', { project: 'zy' })).text, 'zy\nzy: 10 / 10 points (Accepted)\n  + run (Run): AC Accepted, 10 / 10\n');
});

test('#10419 grade: a Zynq\'s exercise whose device has a module, graded with the module left out: Accepted; without its EMIO lines refused, what it lacks said, in Portuguese too', { timeout: 200000 }, async () => {
  await ok('new_project_from_example', { name: 'zc', example: 'gpio-zynq' });
  await ok('grade', { project: 'zc', action: 'new' });
  const rel = 'bench.exercise.json', ex = JSON.parse((await ok('read_file', { project: 'zc', path: rel })).text), zybo = ex.bench.circuit.parts.find(p => p.label === 'zybo');
  assert.equal(zybo.module, 'blink');
  ex.tests[0] = { ...ex.tests[0], ms: 1, controls: [{ node: 'zybo', control: 'sw0', value: 1, at_ms: 0.5 }], expect: [{ node: 'zybo', pin: 'LED0', value: 0, at_ms: 0.4 }, { node: 'zybo', pin: 'LED0', value: 1 }] };
  await ok('write_file', { project: 'zc', path: rel, text: JSON.stringify(ex) });
  await ok('delete_file', { project: 'zc', path: 'zybo/blink.vhd' });
  const set = op => ok('edit_circuit', { project: 'zc', path: 'bench.circ.json', operations: [{ op: 'set', id: zybo.id, ...op }] });
  await set({ module: '' });
  assert.equal((await ok('grade', { project: 'zc' })).text, 'zc\nzc: 10 / 10 points (Accepted)\n  + run (Run): AC Accepted, 10 / 10\n');
  await set({ psEmio: null });
  assert.match((await ok('grade', { project: 'zc' })).text, /zybo: no top module, and a Zynq without one needs a PS program and EMIO lines: it has no EMIO lines/);
  assert.match((await ok('grade', { project: 'zc', language: 'pt' })).text, /zybo: sem módulo de topo, e um Zynq sem ele precisa de um programa do PS e de linhas EMIO: não tem linhas EMIO/);
});

test('#7894 grade: a bench\'s exercise made of the project, checked, filled, run (right, then wrong), its bench taken again, its student\'s copy; what it has not refused', { timeout: 200000 }, async () => {
  await ok('new_project_from_example', { name: 'duo', example: 'uart-avr' });
  const made = await ok('grade', { project: 'duo', action: 'new' }), rel = 'bench.exercise.json';
  assert.equal(made.text, `${rel}: a new exercise of the project's bench (uno (arduino-uno), fpga (basys2)), a first visible test to fill in.`);
  assert.deepEqual(made.data.bench, { devices: [{ id: 'uno', board: 'arduino-uno' }, { id: 'fpga', board: 'basys2' }] });
  const ex = JSON.parse((await ok('read_file', { project: 'duo', path: rel })).text);
  const write = (tests, more = {}) => ok('write_file', { project: 'duo', path: rel, text: JSON.stringify({ ...ex, ...more, tests }) });
  const t = { ...ex.tests[0], ms: 40, expect: [{ node: 'fpga', pin: 'LED1' }, { node: 'uno', pin: 'D13', value: 1, at_ms: 39 }] };
  await write([t]);
  const filled = await ok('grade', { project: 'duo', action: 'expected' });
  assert.equal(filled.text, `${rel}: test run, the expected levels of its 2 pin check(s) from the project's bench\n- fpga.LED1 1\n39 uno.D13 0`);
  assert.equal((await ok('grade', { project: 'duo', action: 'check' })).text, `${rel}: no problem (1 test(s), 1 visible)`);
  assert.equal((await ok('grade', { project: 'duo' })).text, 'duo\nduo: 10 / 10 points (Accepted)\n  + run (Run): AC Accepted, 10 / 10\n');
  await write([{ ...t, expect: [{ node: 'fpga', pin: 'LED1', value: 0 }] }]);
  assert.equal((await ok('grade', { project: 'duo' })).text, 'duo\nduo: 0 / 10 points (Wrong Answer)\n  - run (Run): WA Wrong Answer, 0 / 10\n      at 40 ms: fpga.LED1 is 1, expected 0\n');
  // Ports from the Top: the project's bench, the wiring's choice kept
  await write([{ ...t, expect: filled.data.expect }], { bench: { circuit: { ...ex.bench.circuit, cables: [] }, wiring: 'graded' } });
  assert.equal((await ok('grade', { project: 'duo', action: 'ports' })).text, `${rel}: the bench of the project, uno (arduino-uno), fpga (basys2)`);
  assert.deepEqual(JSON.parse((await ok('read_file', { project: 'duo', path: rel })).text).bench, { ...ex.bench, wiring: 'graded' });
  await ok('grade', { project: 'duo', action: 'student_copy', file: 'duo.exercise.json' });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(xchg, 'duo.exercise.json'), 'utf8')).bench.circuit.cables, []);
  const err = async (args, text) => { const x = await call('grade', args); assert.deepEqual([x.isError, x.text], [true, text]); };
  await err({ project: 'duo', action: 'reference' }, 'grade: the exercise grades a bench: it has no ports, no vectors and no reference design');
  assert.match((await ok('grade', { project: 'duo', action: 'template', folder: 'duo-template', starter_language: 'verilog' })).text, /: the template of duo\.exercise\.json \(9 files: the starter project for the bench of uno, fpga, the visible tests, README\.md, the workflow\)$/);
  assert.ok(fs.existsSync(path.join(xchg, 'duo-template/fpga/uart.v')));
});
