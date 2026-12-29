// UI: a graded exercise (#3192, web/js/exercise-view.js). Project ▸ Exercise… opens the project's exercise (the
// shipped counter4, its files beside it), as a document:
// - its statement, ports and tests;
// - Run Visible Tests, then the ⋮ menu's Run All Tests, on a wrong design and then on a right one: the verdicts, the
//   points and the console's report;
// - the teacher's edits in the Properties panel, saved (the points, a test added and deleted, the ports from the top);
// - the panel folded (remembered), over the page behind ☰ Properties on a narrow window;
// - in Portuguese;
// - a project with no exercise: New Exercise makes one from its top;
// - a teacher's exercise authored from the project (#3831): Reference from the Project, then Expected from the Reference
//   filling a vectors test's outputs, then graded; in Portuguese;
// - packaged for the students (#3841): Export Student Copy and Classroom Template… saved, nothing hidden in them; in
//   Portuguese;
// - a program's exercise (#7894, the shipped lamp-arduino's): made by New Exercise, its board in place of the ports, its
//   run test's lines edited, graded in the page, right and wrong; in Portuguese;
// - a run test's regular expression that backtracks without end (#9764): Time Limit Exceeded, the page answering;
//   a check test's and a test bench's end message too (#9856);
// - a bench's exercise (#7894, the uart-avr example's): made by New Exercise, its devices shown, its lines with their
//   device, filled and graded in the page, right and wrong, its wiring's choice; in Portuguese;
// - the similar submissions of a teacher's run (#9244), in the class's results, with their CSV;
// - the class's results (#3864): a grades.json opened from the Files and by Class Results…, its tables, a student's
//   report in the console, Export CSV; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { setupUi, uiTest, makeProject, readWs, writeWs, waitDownload, ROOT } from './harness.js';
import { readZip, textOf } from '../../core/zip.js';
import { processorProject } from '../../core/processor-board.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const D = '.doc:not([hidden]) .ex';
const EX = path.join(ROOT, 'exercises/counter4');
const read = (f) => fs.readFileSync(path.join(EX, f), 'utf8');
const RIGHT = read('ref/counter4.vhd');
const NO_ENABLE = RIGHT.replace("elsif en = '1' then", 'else');

// #9332: Run Visible Tests and Run All Tests replace each other's messages in the Warnings tab
uiTest('#9332 an exercise\'s warnings replaced by either of its two runs, cleared once the design is right', E, async (page) => {
  await makeProject(env, { name: 'cntw', board: 'basys2', top: 'counter4',
    files: { 'basys2/src/counter4.vhd': NO_ENABLE, 'counter4.exercise.json': read('counter4.exercise.json'), 'tests/count.vec': read('tests/count.vec'), 'ref/counter4.vhd': RIGHT, 'tb/tb_counter4.vhd': read('tb/tb_counter4.vhd') } });
  const pj = await env.server.api('GET', '/api/projects/cntw');
  delete pj.fileTree;
  pj.files = pj.files.filter((f) => f.path === 'basys2/src/counter4.vhd');
  await env.server.api('PUT', '/api/projects/cntw', pj);
  await page.openProject('cntw');
  await page.menu('Project', 'Exercise…');
  await page.waitFor((d) => document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  const run = async (visible) => {
    const from = await page.eval(() => window.__console().length);
    await page.eval((v) => window.Silinx.active.run(v), visible);
    await page.waitFor((n) => /Process "Run (Visible|All) Tests" completed/.test(window.__console().slice(n)), [from], { what: 'the tests run', timeout: 60000 });
  };
  const listed = (want, what) => page.waitFor((w) => JSON.stringify([...document.querySelectorAll('#console-warnings .diag')].map((x) => /Input <en> is never used/.test(x.textContent))) === w, [JSON.stringify(want)], { what });
  await run(true);
  await listed([true], 'the wrong design\'s warning');
  await run(false);
  await listed([true], 'listed once by the other run');
  await writeWs(env, 'cntw', 'basys2/src/counter4.vhd', RIGHT);
  await run(true);
  await listed([], 'cleared by the first');
  await writeWs(env, 'cntw', 'basys2/src/counter4.vhd', NO_ENABLE);
  await run(true);
  await listed([true], 'the wrong design again');
  await writeWs(env, 'cntw', 'basys2/src/counter4.vhd', RIGHT);
  await run(false);
  await listed([], 'cleared by the other');
  assert.equal(await page.eval(() => document.querySelectorAll('#console-errors .diag').length), 0, 'no errors');
});

uiTest('#3192 an exercise: run its visible tests and all of them on a wrong design and a right one; edited by the teacher in its Properties; the panel folded and on a narrow window; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'cnt', board: 'basys2', top: 'counter4',
    files: { 'basys2/src/counter4.vhd': NO_ENABLE, 'counter4.exercise.json': read('counter4.exercise.json'), 'tests/count.vec': read('tests/count.vec'), 'ref/counter4.vhd': RIGHT, 'tb/tb_counter4.vhd': read('tb/tb_counter4.vhd') } });
  // (the teacher's reference and test bench beside the exercise: files of the folder, not sources of the project)
  const pj = await env.server.api('GET', '/api/projects/cnt');
  delete pj.fileTree;
  pj.files = pj.files.filter((f) => f.path === 'basys2/src/counter4.vhd');
  await env.server.api('PUT', '/api/projects/cnt', pj);
  await page.setViewport(1366, 768);
  await page.eval(async () => {
    const [{ prefKey }, { PROPS_KEY }] = await Promise.all([import('/js/prefs.js'), import('/js/exercise-view.js')]);
    localStorage.removeItem(prefKey('silinx.exercise.props.folded')); localStorage.removeItem(PROPS_KEY);
  });
  await page.openProject('cnt');
  const open = async () => {
    await page.menu('Project', 'Exercise…');
    await page.waitFor((d) => window.Silinx.active?.id === 'exercise:counter4.exercise.json' && document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  };
  const look = () => page.eval((d) => {
    const ex = document.querySelector(d), side = ex.querySelector('.ex-side'), shown = (e) => !!e && e.getClientRects().length > 0;
    return {
      tab: window.Silinx.active.tab.querySelector('.tlabel').textContent,
      buttons: [...ex.querySelectorAll('.ex-bar .asm-btn:not(.tb-more-btn)')].filter((b) => shown(b) && !b.closest('.tb-more-menu')).map((b) => `${b.textContent}${b.disabled ? ' (off)' : ''}`),
      title: ex.querySelector('.ex-title').textContent, statement: ex.querySelector('.ex-statement').textContent.slice(0, 30),
      ports: [...ex.querySelectorAll('.ex-ports tr')].map((r) => [...r.children].map((c) => c.textContent).join(' ')),
      tests: [...ex.querySelectorAll('.ex-tests tr')].map((r) => [...r.children].map((c) => c.textContent).join(' | ')),
      status: [...ex.querySelectorAll('.doc-status .ds-f')].map((f) => f.textContent).join(' · '),
      cap: side.querySelector('.asm-cap').textContent, shown: shown(side), over: getComputedStyle(side).position === 'absolute', folded: ex.classList.contains('props-folded'), width: side.offsetWidth,
    };
  }, D);
  const runTests = async (all) => {
    const before = await page.eval(() => window.__console().length);
    if (all) { await page.click(`${D} .ex-bar .tb-more-btn`); await page.click(`${D} .ex-bar .tb-more-menu .asm-btn`, { text: 'Run All Tests' }); }
    else await page.click(`${D} .ex-bar .asm-btn`, { text: 'Run Visible Tests' });
    await page.waitFor((n) => /Process "Run (Visible|All) Tests" (completed|failed)/.test(window.__console().slice(n)), [before], { what: 'the tests run', timeout: 60000 });
    return page.eval((n) => window.__console().slice(n), before);
  };

  await open();
  let L = await look();
  assert.deepEqual({ tab: L.tab, buttons: L.buttons, title: L.title, statement: L.statement, cap: L.cap, status: L.status },
    { tab: 'counter4.exercise.json', buttons: ['Add Test', 'Delete Test', 'Run Visible Tests'], title: '4-bit counter with enable', statement: 'Make counter4, a 4-bit binary ', cap: 'Properties', status: '4 test(s), 2 visible · 100 points' });
  assert.deepEqual(L.ports, ['Port Direction Width', 'clk in 1', 'rst in 1', 'en in 1', 'q out 4']);
  assert.deepEqual(L.tests, ['Test | Kind | Shown | Points | Verdict', 'Counting and the reset | vectors | visible | 30 | ', 'Random inputs against the reference | reference | hidden | 40 | ',
    'The wrap and the reset while counting | testbench | hidden | 20 | ', 'Synthesis: no latch, at most 4 flip-flops | synthesis | visible | 10 | ']);
  assert.deepEqual([L.shown, L.over, L.folded], [true, false, false]);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);

  // the wrong design (en not read): the visible tests, its first difference in the console; the synthesis test run too (#3216)
  let out = await runTests(false);
  assert.match(out, /Started : "Run Visible Tests" \(counter4\.exercise\.json\)\./);
  assert.match(out, /cnt: 10 \/ 40 points \(Wrong Answer\), the visible tests\n {2}WARNING: "basys2\/src\/counter4\.vhd" Line 10: Input <en> is never used\.\n {2}- count \(Counting and the reset\): WA Wrong Answer, 0 \/ 30\n {6}cycle 4 \(vectors line 7\): q is 0100, expected 0011\n/);
  assert.match(out, / {2}\+ impl \(Synthesis: no latch, at most 4 flip-flops\): AC Accepted, 10 \/ 10\nProcess "Run Visible Tests" completed: 10 \/ 40 points\./);
  L = await look();
  assert.deepEqual([L.tests[1], L.tests[4], L.status], ['Counting and the reset | vectors | visible | 0 / 30 | WA', 'Synthesis: no latch, at most 4 flip-flops | synthesis | visible | 10 / 10 | AC', '4 test(s), 2 visible · 10 / 40 points']);
  // the right design: the visible test Accepted; then all of them, the hidden ones too
  await writeWs(env, 'cnt', 'basys2/src/counter4.vhd', RIGHT);
  out = await runTests(false);
  assert.match(out, /Process "Run Visible Tests" completed: 40 \/ 40 points\./);
  assert.doesNotMatch(out, /WARNING/);
  out = await runTests(true);
  assert.match(out, /cnt: 100 \/ 100 points \(Accepted\)\n {2}\+ count \(Counting and the reset\): AC Accepted, 30 \/ 30\n {2}\+ random \(Random inputs against the reference\): AC Accepted, 40 \/ 40 \[hidden\]\n {2}\+ bench \(The wrap and the reset while counting\): AC Accepted, 20 \/ 20 \[hidden\]\n {2}\+ impl \(Synthesis: no latch, at most 4 flip-flops\): AC Accepted, 10 \/ 10\n/);
  L = await look();
  assert.deepEqual(L.tests.slice(1).map((r) => r.split(' | ').slice(3).join(' | ')), ['30 / 30 | AC', '40 / 40 | AC', '20 / 20 | AC', '10 / 10 | AC']);
  assert.equal(L.status, '4 test(s), 2 visible · 100 / 100 points');
  // the synthesis test past its limit: Resource / Timing Limit, the numbers said (the teacher's edit, then back)
  await page.click(`${D} .ex-test`, { index: 3 });
  await page.fill(`${D} [data-prop="test-ffs"]`, '2');
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  out = await runTests(false);
  assert.match(out, / {2}- impl \(Synthesis: no latch, at most 4 flip-flops\): RL Resource \/ Timing Limit, 0 \/ 10\n {6}4 flip-flops, at most 2\nProcess "Run Visible Tests" completed: 30 \/ 40 points\./);
  await page.fill(`${D} [data-prop="test-ffs"]`, '4');
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });

  // the teacher's edits: the selected test's points (saved), a test added then deleted, the ports from the top
  await page.click(`${D} .ex-test`, { index: 0 });
  assert.equal(await page.eval((d) => document.querySelector(`${d} [data-prop="test-id"]`).value, D), 'count');
  await page.fill(`${D} [data-prop="test-points"]`, '35');
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  assert.equal(JSON.parse(await readWs(env, 'cnt', 'counter4.exercise.json')).tests[0].points, 35);
  assert.equal((await look()).status, '4 test(s), 2 visible · 105 points');
  await page.click(`${D} .ex-bar .asm-btn`, { text: 'Add Test' });
  L = await look();
  assert.deepEqual([L.tests.length, L.tests[5], L.status], [6, 'test5 | vectors | visible | 10 | ', '5 test(s), 3 visible · 115 points']);
  assert.equal(await page.eval((d) => document.querySelector(`${d} [data-prop="test-vectors"]`).value, D), 'rst en | q\n');
  await page.click(`${D} .ex-bar .asm-btn`, { text: 'Delete Test' });
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  assert.deepEqual(JSON.parse(await readWs(env, 'cnt', 'counter4.exercise.json')).tests.map((x) => x.id), ['count', 'random', 'bench', 'impl']);
  await page.click(`${D} .ex-bar .tb-more-btn`);
  await page.click(`${D} .ex-bar .tb-more-menu .asm-btn`, { text: 'Ports from the Top' });
  await page.waitConsole(/counter4\.exercise\.json: the top counter4, clk \(in, 1\), rst \(in, 1\), en \(in, 1\), q \(out, 4\)/);

  // the Properties panel folded to a strip, remembered; a click on the strip expands it
  const width = (await look()).width;
  await page.click(`${D} .ex-side .asm-fold`);
  L = await look();
  assert.deepEqual([L.folded, L.width], [true, 24]);
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('exercise:counter4.exercise.json'), { force: true }));
  await open();
  assert.deepEqual([(await look()).folded, (await look()).width], [true, 24], 'remembered');
  await page.click(`${D} .ex-side`);
  assert.deepEqual([(await look()).folded, (await look()).width], [false, width]);
  // a narrow window: the panel hidden, ☰ Properties shows it over the page
  await page.setViewport(900, 700);
  await page.waitFor((d) => !document.querySelector(`${d} .ex-side`).getClientRects().length, [D], { what: 'the panel hidden' });
  assert.equal((await look()).buttons.at(-1), '☰ Properties');
  await page.click(`${D} .ex-bar .asm-btn`, { text: '☰ Properties' });
  L = await look();
  assert.ok(L.shown && L.over, JSON.stringify(L));

  // in Portuguese: the interface's labels, the exercise's own texts in its Portuguese
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('pt')));
  await page.waitFor(() => document.documentElement.lang === 'pt');
  L = await look();
  assert.deepEqual({ buttons: L.buttons, title: L.title, statement: L.statement, cap: L.cap, status: L.status, ports: L.ports[0], tests: L.tests[0], row: L.tests[2] },
    { buttons: ['Adicionar Teste', 'Apagar Teste', 'Executar os Testes Visíveis', '☰ Propriedades'], title: 'Contador de 4 bits com enable', statement: 'Faça o counter4, um contador b',
      cap: 'Propriedades', status: '4 teste(s), 2 visíveis · 105 pontos', ports: 'Porto Direção Largura', tests: 'Teste | Tipo | Mostrado | Pontos | Veredicto', row: 'Entradas aleatórias contra a referência | reference | escondido | 40 | ' });
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('en')));
  await page.waitFor(() => document.documentElement.lang === 'en');
  await page.setViewport(1366, 768);
  assert.doesNotMatch(await page.consoleText(), /ERROR/);
}, { timeout: 240000 });

uiTest('#3192 New Exercise: a project with no exercise gets one of its top, its ports and a first visible test', E, async (page) => {
  await makeProject(env, { name: 'fresh', board: 'basys2', top: 'counter4', files: { 'basys2/src/counter4.vhd': RIGHT } });
  await page.openProject('fresh');
  await page.menu('Project', 'Exercise…');
  await page.waitDialog('Exercise');
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .ex-list').textContent), /This project has no exercise\. A new one is made from its top module, its processor's program or its bench of several devices\./);
  await page.dialogButton('New Exercise');
  await page.waitFor((d) => window.Silinx.active?.id === 'exercise:counter4.exercise.json' && document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the new exercise' });
  const ex = JSON.parse(await readWs(env, 'fresh', 'counter4.exercise.json'));
  assert.deepEqual({ id: ex.id, top: ex.top, ports: ex.ports.map((p) => `${p.name} ${p.dir} ${p.width}`), tests: ex.tests },
    { id: 'counter4', top: 'counter4', ports: ['clk in 1', 'rst in 1', 'en in 1', 'q out 4'],
      tests: [{ id: 'vectors', title: { en: 'Vectors', pt: 'Vetores' }, visible: true, points: 10, kind: 'vectors', clock: 'clk', vectors: 'rst en | q\n' }] });
  await page.waitConsole(/counter4\.exercise\.json: a new exercise of counter4, its ports from the top and a first visible test\./);
  // (a test with no row yet: its problem said when the tests run, as an error of the console)
  await page.click(`${D} .ex-bar .asm-btn`, { text: 'Run Visible Tests' });
  await page.waitConsole(/ERROR: counter4\.exercise\.json: test 1: the vectors have no row[^]*Process "Run Tests" failed: the exercise has problems\./);
}, { timeout: 120000 });

uiTest('#3217 an equivalence test: the design proved equivalent to the reference in the page\'s Yosys, a wrong one\'s first difference; its depth in the Properties', E, async (page) => {
  const ex = JSON.parse(read('counter4.exercise.json'));
  ex.tests = [{ id: 'same', title: 'Equivalent to the reference', visible: true, points: 20, kind: 'equivalence', depth: 12 }];
  await makeProject(env, { name: 'eqv', board: 'basys2', top: 'counter4', files: { 'basys2/src/counter4.vhd': NO_ENABLE, 'counter4.exercise.json': JSON.stringify(ex, null, 2), 'ref/counter4.vhd': RIGHT } });
  const pj = await env.server.api('GET', '/api/projects/eqv');
  delete pj.fileTree;
  pj.files = pj.files.filter((f) => f.path === 'basys2/src/counter4.vhd');
  await env.server.api('PUT', '/api/projects/eqv', pj);
  await page.openProject('eqv');
  await page.menu('Project', 'Exercise…');
  await page.waitFor((d) => window.Silinx.active?.id === 'exercise:counter4.exercise.json' && document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  await page.click(`${D} .ex-test`, { index: 0 });
  assert.equal(await page.eval((d) => document.querySelector(`${d} [data-prop="test-depth"]`).value, D), '12');
  const runVisible = async () => {
    const before = await page.eval(() => window.__console().length);
    await page.click(`${D} .ex-bar .asm-btn`, { text: 'Run Visible Tests' });
    await page.waitFor((n) => /Process "Run Visible Tests" (completed|failed)/.test(window.__console().slice(n)), [before], { what: 'the tests run', timeout: 60000 });
    return page.eval((n) => window.__console().slice(n), before);
  };
  let out = await runVisible();
  assert.match(out, /eqv: 0 \/ 20 points \(Wrong Answer\), the visible tests\n {2}WARNING: "basys2\/src\/counter4\.vhd" Line 10: Input <en> is never used\.\n {2}- same \(Equivalent to the reference\): WA Wrong Answer, 0 \/ 20\n {6}cycle 2: q is 0001, expected 0000\n {6}the inputs, cycle by cycle: 1: rst=0 en=0; 2: rst=0 en=0\nProcess "Run Visible Tests" completed: 0 \/ 20 points\./, out);
  await writeWs(env, 'eqv', 'basys2/src/counter4.vhd', RIGHT);
  out = await runVisible();
  assert.match(out, /eqv: 20 \/ 20 points \(Accepted\), the visible tests\n {2}\+ same \(Equivalent to the reference\): AC Accepted, 20 \/ 20\n {6}equivalent to the reference for every input sequence \(proved signal by signal by induction, the signals matched by name\)\nProcess "Run Visible Tests" completed: 20 \/ 20 points\./, out);
  assert.doesNotMatch(out, /WARNING|ERROR/);
}, { timeout: 120000 });

uiTest('#3831 an exercise authored from the project: Reference from the Project, Expected from the Reference filling the rows written, then graded; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'author', board: 'basys2', top: 'counter4', files: { 'basys2/src/counter4.vhd': RIGHT } });
  await page.openProject('author');
  await page.menu('Project', 'Exercise…');
  await page.waitDialog('Exercise');
  await page.dialogButton('New Exercise');
  await page.waitFor((d) => window.Silinx.active?.id === 'exercise:counter4.exercise.json' && document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the new exercise' });
  const menu = async (text) => { await page.click(`${D} .ex-bar .tb-more-btn`); await page.click(`${D} .ex-bar .tb-more-menu .asm-btn`, { text }); };
  const vectors = () => page.eval((d) => document.querySelector(`${d} [data-prop="test-vectors"]`).value, D);
  // the teacher writes the rows' inputs only
  await page.click(`${D} .ex-test`, { index: 0 });
  await page.fill(`${D} [data-prop="test-vectors"]`, 'rst en | q\n1 0\n0 1\n0 1\n0 0\n0 1\n');
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  // (no reference yet: said in the console)
  await menu('Expected from the Reference');
  await page.waitConsole(/ERROR: test vectors: the exercise has no reference design \(Reference from the Project makes it of the project's\)/);
  await menu('Reference from the Project');
  await page.waitConsole(/counter4\.exercise\.json: the reference, the project's design: basys2\/src\/counter4\.vhd/);
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  assert.deepEqual(JSON.parse(await readWs(env, 'author', 'counter4.exercise.json')).reference, { files: [{ path: 'basys2/src/counter4.vhd', file: 'basys2/src/counter4.vhd' }] });
  await menu('Expected from the Reference');
  await page.waitConsole(/counter4\.exercise\.json: test vectors, the expected outputs of its 5 row\(s\) from the reference\./);
  assert.equal(await vectors(), 'rst en | q\n1 0 | 0\n0 1 | 1\n0 1 | 2\n0 0 | 2\n0 1 | 3\n');
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  assert.equal(JSON.parse(await readWs(env, 'author', 'counter4.exercise.json')).tests[0].vectors, 'rst en | q\n1 0 | 0\n0 1 | 1\n0 1 | 2\n0 0 | 2\n0 1 | 3\n');
  // the exercise graded on the project: Accepted, no warning
  const before = await page.eval(() => window.__console().length);
  await page.click(`${D} .ex-bar .asm-btn`, { text: 'Run Visible Tests' });
  await page.waitFor((n) => /Process "Run Visible Tests" (completed|failed)/.test(window.__console().slice(n)), [before], { what: 'the tests run', timeout: 60000 });
  const out = await page.eval((n) => window.__console().slice(n), before);
  assert.match(out, /author: 10 \/ 10 points \(Accepted\), the visible tests\n {2}\+ vectors \(Vectors\): AC Accepted, 10 \/ 10\nProcess "Run Visible Tests" completed: 10 \/ 10 points\./, out);
  assert.doesNotMatch(out, /WARNING|ERROR/);
  // in Portuguese: the ⋮ menu's labels
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('pt')));
  await page.waitFor(() => document.documentElement.lang === 'pt');
  await page.click(`${D} .ex-bar .tb-more-btn`);
  const items = await page.eval((d) => [...document.querySelectorAll(`${d} .ex-bar .tb-more-menu .asm-btn`)].slice(0, 4).map((b) => `${b.textContent}: ${b.title}`), D);
  assert.deepEqual(items, ['Executar Todos os Testes: Executar todos os testes do exercício, também os escondidos', 'Portos do Topo: O topo e os portos do exercício: os do módulo de topo do projeto; num exercício de bancada: a bancada do projeto',
    'Referência do Projeto: O desenho de referência do exercício: o desenho do projeto', 'Esperado da Referência: Os valores esperados do teste selecionado: as saídas do desenho de referência nas linhas de um teste de vetores; os níveis do programa ou da bancada do projeto nos tempos de um teste de execução']);
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('en')));
  await page.waitFor(() => document.documentElement.lang === 'en');
}, { timeout: 120000 });

uiTest('#3841 an exercise packaged for the students: Export Student Copy and Classroom Template… saved, nothing hidden in them; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'pack', board: 'basys2', top: 'counter4',
    files: { 'basys2/src/counter4.vhd': RIGHT, 'counter4.exercise.json': read('counter4.exercise.json'), 'tests/count.vec': read('tests/count.vec'), 'ref/counter4.vhd': RIGHT, 'tb/tb_counter4.vhd': read('tb/tb_counter4.vhd') } });
  const pj = await env.server.api('GET', '/api/projects/pack');
  delete pj.fileTree;
  pj.files = pj.files.filter((f) => f.path === 'basys2/src/counter4.vhd');
  await env.server.api('PUT', '/api/projects/pack', pj);
  await page.openProject('pack');
  await page.menu('Project', 'Exercise…');
  await page.waitFor((d) => window.Silinx.active?.id === 'exercise:counter4.exercise.json' && document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  const menu = async (text) => { await page.click(`${D} .ex-bar .tb-more-btn`); await page.click(`${D} .ex-bar .tb-more-menu .asm-btn`, { text }); };
  // the student's copy: the visible tests only, the vectors' file written in
  await menu('Export Student Copy');
  const copy = JSON.parse(await fs.promises.readFile(await waitDownload(page, 'counter4.exercise.json'), 'utf8'));
  assert.deepEqual(copy.tests.map((t) => t.id), ['count', 'impl']);
  assert.equal(copy.tests[0].vectors, read('tests/count.vec'));
  assert.equal('reference' in copy, false);
  await page.waitConsole(/counter4\.exercise\.json: the student's copy of counter4\.exercise\.json, its 2 visible test\(s\), no hidden test and no reference\./);
  // the Classroom template, its starter in Verilog
  await menu('Classroom Template…');
  await page.waitDialog('Classroom Template');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay [data-prop="starter-language"]').value), 'vhdl');
  await page.eval(() => { const s = document.querySelector('.dlg-overlay [data-prop="starter-language"]'); s.value = 'verilog'; s.dispatchEvent(new Event('change')); });
  await page.dialogButton('Save Zip');
  const codec = { inflate: (d, limit) => zlib.inflateRawSync(d, { maxOutputLength: Math.max(1, limit) }), deflate: (d) => zlib.deflateRawSync(d) };
  const entries = await readZip(new Uint8Array(await fs.promises.readFile(await waitDownload(page, 'counter4-template.zip'))), codec);
  assert.deepEqual(entries.map((e) => e.path), ['silinx.json', 'src/counter4.v', 'tests/count.vec', 'counter4.exercise.json', 'README.md', '.gitignore', '.github/workflows/silinx-grade.yml']);
  const text = Object.fromEntries(entries.map((e) => [e.path, textOf(e)]));
  assert.equal(text['tests/count.vec'], read('tests/count.vec'));
  assert.match(text['src/counter4.v'], /^\/\/ counter4: the exercise's top module, with the statement's ports\. Its design is yours to write\.\nmodule counter4 \(/);
  assert.equal(JSON.parse(text['silinx.json']).board, 'basys2');
  assert.doesNotMatch(Object.values(text).join('\n'), /tb_counter4|"seed"|"reference"/);
  await page.waitConsole(/counter4-template\.zip: the Classroom template of counter4\.exercise\.json \(7 files: the starter project in Verilog, the visible tests, README\.md, the workflow\)\./);
  assert.doesNotMatch(await page.consoleText(), /ERROR|WARNING/);
  // in Portuguese: the menu's labels and the dialog's
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('pt')));
  await page.waitFor(() => document.documentElement.lang === 'pt');
  await page.click(`${D} .ex-bar .tb-more-btn`);
  const items = await page.eval((d) => [...document.querySelectorAll(`${d} .ex-bar .tb-more-menu .asm-btn`)].slice(4, 6).map((b) => `${b.textContent}: ${b.title}`), D);
  assert.deepEqual(items, ['Exportar a Cópia do Aluno: Guardar o exercício sem os testes escondidos e a referência, para os alunos',
    'Modelo do Classroom…: Guardar o repositório modelo de uma tarefa do GitHub Classroom como um zip']);
  await page.click(`${D} .ex-bar .tb-more-menu .asm-btn`, { text: 'Modelo do Classroom…' });
  await page.waitDialog('Modelo do Classroom');
  const dlg = await page.eval(() => ({ text: document.querySelector('.dlg-overlay .ex-template').textContent, buttons: [...document.querySelectorAll('.dlg-overlay .dlg-buttons button')].map((b) => b.textContent) }));
  assert.match(dlg.text, /^O repositório modelo de uma tarefa do GitHub Classroom: .*Linguagem do projeto inicial/);
  assert.deepEqual(dlg.buttons, ['Guardar o Zip', 'Cancelar']);
  await page.dialogButton('Cancelar');
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('en')));
  await page.waitFor(() => document.documentElement.lang === 'en');
}, { timeout: 120000 });

uiTest('Classroom Template…: a visible test\'s file that is the starter project\'s top makes no template, its error in the console', E, async (page) => {
  const ex = JSON.parse(read('counter4.exercise.json'));
  ex.tests[2] = { ...ex.tests[2], visible: true, files: [{ path: 'tb/tb_counter4.vhd', file: 'src/counter4.vhd' }] };
  await makeProject(env, { name: 'packx', board: 'basys2', top: 'counter4',
    files: { 'src/counter4.vhd': RIGHT, 'counter4.exercise.json': JSON.stringify(ex, null, 2), 'tests/count.vec': read('tests/count.vec'), 'ref/counter4.vhd': RIGHT } });
  await page.openProject('packx');
  await page.menu('Project', 'Exercise…');
  await page.waitFor((d) => window.Silinx.active?.id === 'exercise:counter4.exercise.json' && document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  await page.click(`${D} .ex-bar .tb-more-btn`);
  await page.click(`${D} .ex-bar .tb-more-menu .asm-btn`, { text: 'Classroom Template…' });
  await page.waitDialog('Classroom Template');
  await page.dialogButton('Save Zip');
  await page.waitConsole(/No template made: the exercise has problems\./);
  const lines = (await page.consoleText()).split('\n').filter((l) => /ERROR|WARNING|template/.test(l));
  assert.deepEqual(lines.map((l) => l.replace(/^\[[^\]]*\]\s*/, '')), [
    'ERROR: a visible test\'s file, src/counter4.vhd, is not one a template takes (the starter project\'s, a hidden one or build/\'s): give it another name',
    'No template made: the exercise has problems.']);
}, { timeout: 120000 });

uiTest('#3864 the class\'s results: a grades.json from the Files and by Class Results…, the tests weakest first, the students, a report in the console, Export CSV; Portuguese', E, async (page) => {
  const { gradeTests, summarize, referenceVectors } = await import('../../core/grade.js');
  const { csvReport } = await import('../../core/grade-report.js');
  const ex = JSON.parse(read('counter4.exercise.json'));
  ex.tests = ex.tests.filter((t) => t.kind === 'vectors' || t.kind === 'reference').map((t) => (t.file ? { ...t, file: undefined, vectors: read(t.file) } : t));
  ex.reference = { files: [{ path: 'ref/counter4.vhd', text: RIGHT }] };
  const vectors = { random: referenceVectors(ex, ex.tests[1]) };
  const results = [];
  for (const [n, text] of [['rui', NO_ENABLE], ['ana', RIGHT], ['eva', 'entity counter4 is']]) {
    const sub = { project: { files: [{ path: 'basys2/src/counter4.vhd', lang: 'vhdl', role: 'design' }] }, files: new Map([['basys2/src/counter4.vhd', text]]) };
    results.push(summarize(ex, n, await gradeTests(ex, sub, { vectors })));
  }
  const json = JSON.stringify(results, null, 2);
  await makeProject(env, { name: 'cls', board: 'basys2', top: 'counter4', files: { 'basys2/src/counter4.vhd': RIGHT, 'counter4.exercise.json': read('counter4.exercise.json'), 'tests/count.vec': read('tests/count.vec'), 'runs/class.grades.json': json } });
  await page.openProject('cls');
  const R = '.doc:not([hidden]) .ex-results';
  await page.eval(() => window.SilinxApp.openFile('runs/class.grades.json'));
  await page.waitFor((d) => window.Silinx.active?.id === 'results:runs/class.grades.json' && document.querySelector(d)?.dataset.ready === '1', [R], { what: 'the results' });
  const look = () => page.eval((d) => {
    const el = document.querySelector(d), rows = (sel) => [...el.querySelectorAll(`${sel} tr`)].map((r) => [...r.children].map((c) => c.textContent).join(' | '));
    return { tab: window.Silinx.active.tab.querySelector('.tlabel').textContent, buttons: [...el.querySelectorAll('.ex-bar .asm-btn')].map((b) => b.textContent),
      heads: [...el.querySelectorAll('h3')].map((x) => x.textContent), tests: rows('.ex-class-tests'), students: rows('.ex-class-students'),
      status: [...el.querySelectorAll('.doc-status .ds-f')].map((f) => f.textContent).join(' · ') };
  }, R);
  let L = await look();
  assert.deepEqual(L, { tab: 'class.grades.json', buttons: ['Export CSV'], heads: ['Tests, the weakest first', 'Students'],
    tests: ['Test | Shown | Points | Accepted | Most often', 'Counting and the reset | visible | 30 | 1 / 3 (33%) | WA (1)', 'Random inputs against the reference | hidden | 40 | 1 / 3 (33%) | WA (1)'],
    students: ['Student | Points | Verdict | count | random', 'ana | 70 / 70 | AC | AC 30 | AC 40', 'eva | 0 / 70 | CE | CE 0 | CE 0', 'rui | 0 / 70 | WA | WA 0 | WA 0'],
    status: '3 student(s) · 1 Accepted · mean 23.33 / 70 points' });
  // a student's report in the console
  const before = await page.eval(() => window.__console().length);
  await page.click(`${R} .ex-class-students tr[data-student="rui"]`);
  await page.waitFor((n) => /rui: 0 \/ 70 points \(Wrong Answer\)/.test(window.__console().slice(n)), [before], { what: 'the report' });
  assert.match(await page.eval((n) => window.__console().slice(n), before), /rui: 0 \/ 70 points \(Wrong Answer\)\n {2}WARNING: "basys2\/src\/counter4\.vhd" Line 10: Input <en> is never used\.\n {2}- count \(Counting and the reset\): WA Wrong Answer, 0 \/ 30\n {6}cycle 4/);
  // Export CSV: --csv's
  await page.click(`${R} .ex-bar .asm-btn`, { text: 'Export CSV' });
  assert.equal(await fs.promises.readFile(await waitDownload(page, 'class.grades.csv'), 'utf8'), csvReport(results, ex));
  await page.waitConsole(/class\.grades\.csv: the results of 3 student\(s\), one row per student\./);
  // Class Results…: the same file picked from the computer
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('results:runs/class.grades.json'), { force: true }));
  const picked = path.join(page.downloadDir, 'picked.grades.json');
  await fs.promises.writeFile(picked, json);
  await page.menu('Project', 'Exercise…');
  await page.waitFor((d) => document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  await page.click(`${D} .ex-bar .tb-more-btn`);
  await page.click(`${D} .ex-bar .tb-more-menu .asm-btn`, { text: 'Class Results…' });
  await page.waitDialog('Class Results');
  await page.setFiles('.dlg-overlay input[data-field=file]', [picked]);
  await page.dialogButton('Open');
  await page.waitFor((d) => window.Silinx.active?.id === 'results:picked.grades.json' && document.querySelector(d)?.dataset.ready === '1', [R], { what: 'the picked results' });
  assert.deepEqual((await look()).students.slice(1), L.students.slice(1));
  // a file that is not results: said in the console
  await writeWs(env, 'cls', 'bad.grades.json', '{"x": 1}');
  await page.eval(() => window.SilinxApp.openFile('bad.grades.json'));
  await page.waitConsole(/ERROR: bad\.grades\.json: not a list of results \(silinx grade --json writes one\)/);
  // in Portuguese
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('pt')));
  await page.waitFor(() => document.documentElement.lang === 'pt');
  L = await look();
  assert.deepEqual({ buttons: L.buttons, heads: L.heads, tests: L.tests[0], students: L.students[0], status: L.status, row: L.tests[2] },
    { buttons: ['Exportar CSV'], heads: ['Testes, o mais fraco primeiro', 'Alunos'], tests: 'Teste | Mostrado | Pontos | Aceites | Mais frequente', students: 'Aluno | Pontos | Veredicto | count | random',
      status: '3 aluno(s) · 1 aceite(s) · média de 23.33 / 70 pontos', row: 'Random inputs against the reference | escondido | 40 | 1 / 3 (33%) | WA (1)' });
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('en')));
  await page.waitFor(() => document.documentElement.lang === 'en');
}, { timeout: 120000 });

uiTest('#9244 the class\'s results with the submissions compared: the similar pairs, a hint and not a verdict, their files, those too small to tell; Export Similarity CSV; Portuguese', E, async (page) => {
  const { similarityCsv } = await import('../../core/similarity.js');
  const results = ['ana', 'eva', 'rui', 'zoe'].map((submission) => ({ submission, exercise: 'x', points: 10, max: 10, verdict: 'AC', design: { verdict: null, messages: [], warnings: [] }, tests: [{ id: 'one', title: 'One', visible: true, verdict: 'AC', points: 10, max: 10, messages: [] }] }));
  const similarity = { threshold: 60, compared: 2, pairs: [{ a: 'ana', b: 'rui', kind: 'state diagram', score: 92, files: [{ a: 'src/a.fsm.json', b: 'src/<b>.fsm.json', score: 92 }] }], small: ['eva'], failed: [{ submission: 'zoe', reason: 'no such file or folder' }] };
  await makeProject(env, { name: 'alike', board: 'basys2', top: 'counter4', files: { 'basys2/src/counter4.vhd': RIGHT, 'class.grades.json': JSON.stringify({ results, similarity }), 'none.grades.json': JSON.stringify({ results, similarity: { ...similarity, pairs: [], small: [], failed: [] } }) } });
  await page.openProject('alike');
  const R = '.doc:not([hidden]) .ex-results';
  const open = async (f) => { await page.eval((x) => window.SilinxApp.openFile(x), f); await page.waitFor((d, x) => window.Silinx.active?.id === `results:${x}` && document.querySelector(d)?.dataset.ready === '1', [R, f], { what: f }); };
  const look = () => page.eval((d) => { const el = document.querySelector(d), rows = (s) => [...el.querySelectorAll(`${s} tr`)].map((r) => [...r.children].map((c) => c.textContent).join(' | ')); return { head: [...el.querySelectorAll('h3')].at(-1).textContent, buttons: [...el.querySelectorAll('.ex-bar .asm-btn')].map((b) => b.textContent), pairs: rows('.ex-similar'), rest: rows('.ex-similar-rest') }; }, R);
  await open('class.grades.json');
  assert.deepEqual(await look(), { head: 'Similar submissions: a hint to look at, not a verdict', buttons: ['Export CSV', 'Export Similarity CSV'],
    pairs: ['Student | Similar to | Similarity | Compared | Files to compare', 'ana | rui | 92% | State diagram | src/a.fsm.json ~ src/<b>.fsm.json (92%)'], rest: ['Too small to tell | eva', 'Not compared | zoe (no such file or folder)'] });
  await page.click(`${R} .ex-bar .asm-btn`, { text: 'Export Similarity CSV' });
  assert.equal(await fs.promises.readFile(await waitDownload(page, 'class.grades.similarity.csv'), 'utf8'), similarityCsv(similarity));
  await page.waitConsole(/class\.grades\.similarity\.csv: 1 pair\(s\) of similar submissions, a hint to look at, not a verdict\./);
  // (a student's report, in the console: none of it)
  const before = await page.eval(() => window.__console().length);
  await page.click(`${R} .ex-class-students tr[data-student="ana"]`);
  await page.waitFor((n) => /ana: 10 \/ 10 points/.test(window.__console().slice(n)), [before], { what: 'the report' });
  assert.doesNotMatch(await page.eval((n) => window.__console().slice(n), before), /rui|[Ss]imilar/);
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('pt')));
  await page.waitFor(() => document.documentElement.lang === 'pt');
  assert.deepEqual(await look(), { head: 'Submissões parecidas: uma pista para ver, não um veredicto', buttons: ['Exportar CSV', 'Exportar CSV da Semelhança'],
    pairs: ['Aluno | Parecida com | Semelhança | Comparado | Ficheiros a comparar', 'ana | rui | 92% | Diagrama de estados | src/a.fsm.json ~ src/<b>.fsm.json (92%)'], rest: ['Pequenas demais para dizer | eva', 'Não comparadas | zoe (no such file or folder)'] });
  await open('none.grades.json');
  assert.deepEqual([(await look()).pairs.slice(1), (await look()).rest], [['nenhuma de 60% ou mais'], []]);
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('en')));
  await page.waitFor(() => document.documentElement.lang === 'en');
}, { timeout: 120000 });

uiTest('#9764 a run test\'s regular expression that backtracks without end: Time Limit Exceeded, the page answering meanwhile, the next test graded', E, async (page) => {
  await env.server.api('POST', '/api/projects', { name: 'lampre', template: 'empty', start: 'multi' });
  const pj = await env.server.api('GET', '/api/projects/lampre');
  delete pj.fileTree;
  const made = processorProject(pj, 'arduino-uno');
  for (const w of made.writes) await writeWs(env, 'lampre', w.path, w.text);
  await env.server.api('PUT', '/api/projects/lampre', made.project);
  // (it sends 40 letters a, then !, at 9600 baud)
  await writeWs(env, 'lampre', 'uno/blink.asm', 'ldi r16, 103\nsts 0xC4, r16\nldi r16, 0x08\nsts 0xC1, r16\nldi r18, 40\nnext:\nldi r17, 0x61\nrcall send\ndec r18\nbrne next\nldi r17, 0x21\nrcall send\nloop:\nrjmp loop\nsend:\nlds r16, 0xC0\nsbrs r16, 5\nrjmp send\nsts 0xC6, r17\nret\n');
  const run = (id, text) => ({ id, visible: true, points: 10, kind: 'run', ms: 60, limits: { seconds: 5 }, expect: [{ text }] });
  await writeWs(env, 'lampre', 'uno.exercise.json', JSON.stringify({ silinxExercise: 1, id: 'lampre', title: 'Lamp', program: { board: 'arduino-uno' }, tests: [run('slow', '/^(a+)+$/'), run('next', '/a!$/')] }));
  await page.openProject('lampre');
  await page.menu('Project', 'Exercise…');
  await page.waitFor((d) => document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  const from = await page.eval(() => window.__console().length);
  await page.eval(() => { window.__ticks = 0; window.__beat = setInterval(() => window.__ticks++, 50); });
  await page.click(`${D} .ex-bar .asm-btn`, { text: 'Run Visible Tests' });
  await page.waitFor((n) => /Process "Run Visible Tests" (completed|failed)/.test(window.__console().slice(n)), [from], { what: 'the tests run', timeout: 60000 });
  const [text, ticks] = await page.eval((n) => { clearInterval(window.__beat); return [window.__console().slice(n), window.__ticks]; }, from);
  assert.match(text, /lampre: 10 \/ 20 points \(Time Limit Exceeded\), the visible tests\n {2}- slow: TLE Time Limit Exceeded, 0 \/ 10\n {6}the test took more than 5 s\n {2}\+ next: AC Accepted, 10 \/ 10\n/);
  assert.doesNotMatch(text, /WARNING|ERROR/);
  assert.ok(ticks > 10, `${ticks} ticks of the page's timer`);
});

uiTest('#9856 a check test\'s pattern and a test bench\'s end message that backtrack without end: Time Limit Exceeded each, the page answering meanwhile, the next test graded', E, async (page) => {
  const line = `${'a'.repeat(40)}!`;
  await makeProject(env, { name: 'patw', board: 'basys2', top: 'm', files: { 'basys2/src/m.v': `// ${line}\nmodule m(input a, output y);\nassign y = a;\nendmodule\n` } });
  const tb = `module tb;\nreg a = 0; wire y;\nm u(.a(a), .y(y));\ninitial begin #10 $display("${line}"); $finish; end\nendmodule\n`;
  const test = (id, more) => ({ id, visible: true, points: 10, limits: { seconds: 3 }, ...more });
  const bench = { kind: 'testbench', top: 'tb', files: [{ path: 'tb.v', text: tb }] };
  await writeWs(env, 'patw', 'm.exercise.json', JSON.stringify({ silinxExercise: 1, id: 'patw', title: 'M', top: 'm', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }], tests: [
    test('file', { kind: 'check', checks: [{ check: 'file', path: 'basys2/src/m.v', contains: ['/ (a+)+$/'] }] }), test('end', { ...bench, done: '/^(a+)+$/' }), test('next', { ...bench, done: '/a!$/' })] }));
  await page.openProject('patw');
  await page.menu('Project', 'Exercise…');
  await page.waitFor((d) => document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  const from = await page.eval(() => window.__console().length);
  await page.eval(() => { window.__ticks = 0; window.__beat = setInterval(() => window.__ticks++, 50); });
  await page.click(`${D} .ex-bar .asm-btn`, { text: 'Run Visible Tests' });
  await page.waitFor((n) => /Process "Run Visible Tests" (completed|failed)/.test(window.__console().slice(n)), [from], { what: 'the tests run', timeout: 60000 });
  const [text, ticks] = await page.eval((n) => { clearInterval(window.__beat); return [window.__console().slice(n), window.__ticks]; }, from);
  assert.match(text, /patw: 10 \/ 30 points \(Time Limit Exceeded\), the visible tests\n {2}- file: TLE Time Limit Exceeded, 0 \/ 10\n {6}the test took more than 3 s\n {2}- end: TLE Time Limit Exceeded, 0 \/ 10\n {6}the test took more than 3 s\n {2}\+ next: AC Accepted, 10 \/ 10\n/);
  assert.doesNotMatch(text, /WARNING|ERROR/);
  assert.ok(ticks > 10, `${ticks} ticks of the page's timer`);
});

uiTest('#7894 a program\'s exercise: New Exercise on an Arduino\'s project, its board shown, its run test\'s lines in the Properties, run in the page wrong and then right; a wrong line said; Portuguese', E, async (page) => {
  // (a processor board's project, as New Project makes it: its bench and its starter, blink.asm)
  await env.server.api('POST', '/api/projects', { name: 'lampui', template: 'empty', start: 'multi' });
  const pj = await env.server.api('GET', '/api/projects/lampui');
  delete pj.fileTree;
  const made = processorProject(pj, 'arduino-uno'), asm = 'uno/blink.asm';
  for (const w of made.writes) await writeWs(env, 'lampui', w.path, w.text);
  await env.server.api('PUT', '/api/projects/lampui', made.project);
  // (assembly, assembled in the page: no download in a UI test)
  const program = (high) => `ldi r16, 0x20\nout 0x04, r16\n${high ? 'out 0x05, r16\n' : ''}loop:\nrjmp loop\n`;
  await writeWs(env, 'lampui', asm, program(false));
  await page.setViewport(1366, 768);
  await page.openProject('lampui');
  await page.menu('Project', 'Exercise…');
  await page.dialogButton('New Exercise');
  await page.waitFor((d) => document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  assert.match(await page.consoleText(), /uno\.exercise\.json: a new exercise of uno's program \(arduino-uno\), a first visible test to fill in\./);
  const look = () => page.eval((d) => { const x = document.querySelector(d); return { heads: [...x.querySelectorAll('h3')].map((e) => e.textContent), board: [...x.querySelectorAll('.ex-program td')].map((e) => e.textContent), ports: !!x.querySelector('.ex-ports'),
    labels: [...x.querySelectorAll('.ex-props .ex-field > span')].map((e) => e.textContent), kinds: [...x.querySelectorAll('[data-prop="test-kind"] option')].map((e) => e.value), verdicts: [...x.querySelectorAll('.ex-verdict')].map((e) => e.textContent) }; }, D);
  const L = await look();
  assert.deepEqual([L.heads, L.board, L.ports, L.kinds], [['Graded program', 'Tests', 'Exercise', 'Test'], ['Arduino Uno', '9600'], false, ['run', 'check']]);
  assert.deepEqual(L.labels.slice(-5), ['Run time (ms)', 'Pins driven', 'Serial text sent', 'Expected', 'No warnings']);
  const fill = (prop, value) => page.eval((d, p, v) => { const e = document.querySelector(`${d} [data-prop="${p}"]`); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, D, prop, value);
  const test0 = () => page.eval(() => window.Silinx.active.exercise().tests[0]);
  await fill('test-ms', '20');
  await fill('test-controls', '5 D2 1');
  await fill('test-expect', '10 D13 1');
  assert.deepEqual([(await test0()).ms, (await test0()).controls, (await test0()).expect], [20, [{ control: 'D2', value: 1, at_ms: 5 }], [{ pin: 'D13', value: 1, at_ms: 10 }]]);
  // a line that is none: said, the test as it was
  await fill('test-expect', 'D13 on');
  assert.match(await page.consoleText(), /ERROR: test run: expect line 1: 'D13 on' is not <ms> <pin> <0, 1 or z>, nor <ms> "<text>"/);
  assert.deepEqual((await test0()).expect, [{ pin: 'D13', value: 1, at_ms: 10 }]);
  const run = async () => {
    const from = await page.eval(() => window.__console().length);
    await page.click(`${D} .ex-bar .asm-btn`, { text: 'Run Visible Tests' });
    await page.waitFor((n) => /Process "Run Visible Tests" (completed|failed)/.test(window.__console().slice(n)), [from], { what: 'the tests run', timeout: 60000 });
    return page.eval((n) => window.__console().slice(n), from);
  };
  assert.match(await run(), /lampui: 0 \/ 10 points \(Wrong Answer\), the visible tests\n {2}- run \(Run\): WA Wrong Answer, 0 \/ 10\n {6}at 10 ms: D13 is 0, expected 1\n/);
  await writeWs(env, 'lampui', asm, program(true));
  const right = await run();
  assert.match(right, /lampui: 10 \/ 10 points \(Accepted\), the visible tests\n {2}\+ run \(Run\): AC Accepted, 10 \/ 10\n/);
  assert.doesNotMatch(right, /WARNING|ERROR/);
  assert.deepEqual((await look()).verdicts, ['AC']);
  // Expected from the Reference (the ⋮ menu): its levels, written wrong, those of the project's program
  await fill('test-expect', '10 D13 0\n1 D7 1\n- "ON"');
  await page.eval((d) => document.querySelector(`${d} [data-cmd="expected-from-reference"]`).click(), D);
  await page.waitConsole(/uno\.exercise\.json: test run, the expected levels of its 2 pin check\(s\) from the project's program\./);
  await page.waitConsole(/WARNING: test run: the project's program: at 20 ms: the serial port has not sent "ON" \(it has sent nothing\)/);
  assert.deepEqual((await test0()).expect, [{ pin: 'D13', value: 1, at_ms: 10 }, { pin: 'D7', value: 'z', at_ms: 1 }, { text: 'ON' }]);
  assert.equal(await page.eval((d) => document.querySelector(`${d} [data-prop="test-expect"]`).value, D), '10 D13 1\n1 D7 z\n- "ON"');
  // (each processor board, the PICDEMs' too, their C built by Silinx, #10325, the Uno R4s, #10124, and the dsPIC33's, #11044; one whose serial port is MicroPython's console has no baud)
  const options = await page.eval((d) => [...document.querySelectorAll(`${d} [data-prop="board"] option`)].map((e) => e.value), D);
  assert.deepEqual([options.length, ...['pico2', 'nucleo-f401re', 'picdem2plus', 'picdem4', 'uno-r4-minima', 'uno-r4-wifi', 'explorer-1632-dspic33', 'explorer-1632-pic32'].map((b) => options.includes(b))], [37, true, true, true, true, true, true, true, true]);
  await fill('board', 'pico2');
  let B = await look();
  assert.deepEqual([B.board, B.labels.includes('Serial port (baud)')], [['Raspberry Pi Pico 2'], false]);
  await fill('board', 'arduino-uno');
  B = await look();
  assert.deepEqual([B.board, B.labels.includes('Serial port (baud)')], [['Arduino Uno', '9600'], true]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const P = await look();
    assert.equal(P.heads[0], 'Programa avaliado');
    assert.deepEqual(P.labels.slice(-5), ['Tempo de execução (ms)', 'Pinos atuados', 'Texto enviado pela porta série', 'Esperado', 'Sem avisos']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // a Pico's Python firmware (#9996): MicroPython's, not written, or CircuitPython's, shown; another board has none
  const program0 = () => page.eval(() => window.Silinx.active.exercise().program), firmware = () => page.eval((d) => document.querySelector(`${d} [data-prop="runtime"]`)?.value ?? null, D);
  assert.equal(await firmware(), null);
  await fill('board', 'pico');
  assert.deepEqual([await firmware(), await program0()], ['micropython', { board: 'pico' }]);
  await fill('runtime', 'circuitpython');
  assert.deepEqual([await firmware(), await program0(), (await look()).board], ['circuitpython', { board: 'pico', runtime: 'circuitpython' }, ['Raspberry Pi Pico', 'CircuitPython']]);
  await fill('board', 'arduino-uno');
  assert.deepEqual([await firmware(), await program0()], [null, { board: 'arduino-uno' }]);
});

uiTest('#7894 a bench\'s exercise: New Exercise on a project of several devices, its devices shown, its run test filled from the bench and run in the page, right and then wrong; the wiring graded; Portuguese', E, async (page) => {
  await env.server.api('POST', '/api/projects', { name: 'duoui', template: 'uart-avr' });
  await page.setViewport(1366, 768);
  await page.openProject('duoui');
  await page.menu('Project', 'Exercise…');
  await page.dialogButton('New Exercise');
  await page.waitFor((d) => document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  assert.match(await page.consoleText(), /bench\.exercise\.json: a new exercise of the project's bench \(uno \(arduino-uno\), fpga \(basys2\)\), a first visible test to fill in\./);
  const look = () => page.eval((d) => { const x = document.querySelector(d); return { heads: [...x.querySelectorAll('h3')].map((e) => e.textContent), devices: [...x.querySelectorAll('.ex-bench td')].map((e) => e.textContent),
    ports: !!x.querySelector('.ex-ports'), wiring: x.querySelector('[data-prop="wiring"]').closest('.ex-field').querySelector('span').textContent, kinds: [...x.querySelectorAll('[data-prop="test-kind"] option')].map((e) => e.value), verdicts: [...x.querySelectorAll('.ex-verdict')].map((e) => e.textContent).filter(Boolean) }; }, D);
  const L = await look();
  assert.deepEqual([L.heads, L.devices, L.ports, L.wiring, L.kinds], [['Graded bench', 'Tests', 'Exercise', 'Test'], ['uno', 'Arduino Uno', 'fpga', 'Digilent Basys2'], false, 'Wiring graded', ['run', 'check']]);
  const fill = (prop, value) => page.eval((d, p, v) => { const e = document.querySelector(`${d} [data-prop="${p}"]`); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, D, prop, value);
  const ex = () => page.eval(() => window.Silinx.active.exercise());
  await fill('test-ms', '40');
  await fill('test-expect', '39 D13 1');
  assert.match(await page.consoleText(), /ERROR: test run: expect line 1: '39 D13 1' is not <ms> <device>\.<pin> <0, 1 or z>, nor <ms> <terminal> "<text>"/);
  await fill('test-expect', '39 uno.D13 1\n- fpga.LED1 0');
  const before = await page.eval(() => window.__console().length);
  await page.eval((d) => document.querySelector(`${d} [data-cmd="expected-from-reference"]`).click(), D);
  // (Yosys and the bench's engines loaded, the FPGA's design synthesised, 40 ms of the bench run)
  const filled = await page.waitFor((n) => /expected levels of its|ERROR: test run: /.test(window.__console().slice(n)) && window.__console().slice(n), [before], { what: 'the expected levels', timeout: 60000 });
  assert.match(filled, /bench\.exercise\.json: test run, the expected levels of its 2 pin check\(s\) from the project's bench\./);
  assert.doesNotMatch(filled, /WARNING|ERROR/);
  assert.deepEqual((await ex()).tests[0].expect, [{ node: 'uno', pin: 'D13', value: 0, at_ms: 39 }, { node: 'fpga', pin: 'LED1', value: 1 }]);
  const run = async () => {
    const from = await page.eval(() => window.__console().length);
    await page.click(`${D} .ex-bar .asm-btn`, { text: 'Run Visible Tests' });
    await page.waitFor((n) => /Process "Run Visible Tests" (completed|failed)/.test(window.__console().slice(n)), [from], { what: 'the tests run', timeout: 60000 });
    return page.eval((n) => window.__console().slice(n), from);
  };
  const right = await run();
  assert.match(right, /duoui: 10 \/ 10 points \(Accepted\), the visible tests\n {2}\+ run \(Run\): AC Accepted, 10 \/ 10\n/);
  assert.doesNotMatch(right, /WARNING|ERROR/);
  await fill('test-expect', '- fpga.LED1 0');
  assert.match(await run(), /at 40 ms: fpga\.LED1 is 1, expected 0\n/);
  assert.deepEqual((await look()).verdicts, ['WA']);
  await page.click(`${D} [data-prop="wiring"]`);
  assert.equal((await ex()).bench.wiring, 'graded');
  await page.eval((d) => document.querySelector(`${d} [data-cmd="ports-from-top"]`).click(), D);
  await page.waitConsole(/bench\.exercise\.json: the bench of the project, uno \(arduino-uno\), fpga \(basys2\)\./);
  assert.equal((await ex()).bench.wiring, 'graded');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const P = await look();
    assert.deepEqual([P.heads[0], P.wiring], ['Bancada avaliada', 'Ligações avaliadas']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});
