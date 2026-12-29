// A graded exercise (#3192, core/grade-format.js) as a document: a project's *.exercise.json opened from the Files or
// by Project ▸ Exercise… (which makes one when the project has none: its top and ports, a first visible test). As every
// viewer (docs/UI-GUIDELINES.md): its toolbar (Add Test, Delete Test, Run Visible Tests, ☰ Properties on a narrow
// screen, the ⋮ menu's Run All Tests, Ports from the Top, Reference from the Project and Expected from the Reference,
// #3831: a teacher's exercise made from the project that holds the right design; Export Student Copy and Classroom
// Template…, #3841: web/js/exercise-package.js; Class Results…, the class's results of a teacher's run, #3864:
// web/js/grade-results-view.js), the statement in the interface's language, the ports, the
// tests with their verdicts and points once run, the Properties side panel on the right (the exercise's title,
// statement and top, the selected test's settings: web/js/exercise-props.js), its status line, and every message in the
// console. The tests run on the project as it is saved, in the page (core/grade.js, the grading of `silinx grade` and of
// the MCP server's `grade` tool, its step limit; the synthesis tests in the flow's worker, web/js/grade-synth-browser.js,
// #3216); the student's copy of an exercise has its visible tests only, the teacher's all.
import { h, dialog } from './ui.js';
import { api } from './api.js';
import { S, findDoc, openDoc, setDirty } from './app.js';
import { log, startRun, uiLog } from './console.js';
import { saveAll } from './processes.js';
import { getLanguage, onLanguageChange } from './i18n.js';
import { mountSideFold } from './side-fold.js';
import { panelToggle } from './narrow.js';
import { statusLine } from './status-line.js';
import { toolbarMenu } from './toolbar-menu.js';
import { mountExerciseProps } from './exercise-props.js';
import { exportStudentCopy, classroomTemplateDialog } from './exercise-package.js';
import { browserSynthesize } from './grade-synth-browser.js';
import { matchInWorker, firstInWorker } from '/core/pattern-worker.js';
import { benchTestInWorker } from './bench-remote.js';
import { isExerciseFile, exerciseProblems, localize, testsOf, pointsOf, limitsOf, withFileTexts, isProgram, newExercise, newProgramExercise, newRunTest, exerciseFileOf, VERDICTS, isBench, isModule, newBenchExercise } from '/core/grade-format.js';
import { gradeTests, summarize, referenceVectors } from '/core/grade.js';
import { exerciseUnitNames, submissionSources } from '/core/grade-design.js';
import { loadCircuitHdl, needsCircuitHdl } from '/core/circuit-hdl-lazy.js';   // (#9987)
import { projectReference, expectedFromReference } from '/core/grade-author.js';
import { noModule, baudOf, hasBaud, programProblems, projectProgram, runtimeName } from '/core/grade-program-format.js';
import { NO_BENCH, benchDevices, benchProblems, deviceBoard, devicesText, exerciseBench, projectBench } from '/core/grade-bench-format.js';
import { mcuBoard } from '/core/bench-doc.js';
import { textReport } from '/core/grade-report.js';
import { compile, elaborate } from '/core/compile.js';
import { primitiveSources } from '/core/unisim.js';

export const PROPS_KEY = 'silinx.narrow.exprops';   // (the Properties panel shown on a narrow screen)
const lang = () => (getLanguage() === 'pt' ? 'pt' : 'en');
const TEXT = p => !/\.(bit|bin|ncd|ngc|ngd|zip|png|jpe?g|gif|pdf)$/i.test(p) && !/^build\//.test(p) && !isExerciseFile(p);

// (a program's compilers, the page's Build's, each had when a program needs it, #7894)
async function programCompilers(log) {
  const { PAGE_TOOLS } = await import('./bench-firmware-build.js');
  return Object.fromEntries(['avrGcc', 'msp430Gcc', 'mipsGcc', 'xc16', 'clang', 'clangRiscv'].map(k => [k, () => PAGE_TOOLS[k](log)]));
}

/** The project `name` as a submission (core/grade-design.js): its silinx.json and its files' texts, as they are saved. */
async function projectSubmission(name) {
  const pj = await api.project(name);
  const files = new Map();
  for (const p of (pj.fileTree || []).filter(TEXT)) { try { files.set(p, await api.readFile(name, p)); } catch { /* not readable */ } }
  if (needsCircuitHdl([...files.keys()])) await loadCircuitHdl();
  return { project: pj, files };
}

/** The project's top and its ports, as an exercise states them ({ top, ports }), or the reason it has none. */
async function topPorts(name) {
  const sub = await projectSubmission(name);
  const top = sub.project.top;
  if (!top) return { error: 'the project has no top module' };
  const { sources } = submissionSources(sub);
  const lib = compile([...primitiveSources(sources), ...sources]);
  const d = elaborate(lib, top);
  const errs = [...lib.errors, ...d.diags].filter(x => x.severity === 'error');
  if (errs.length || !d.top) return { error: `the top ${top} does not compile${errs[0] ? `: "${errs[0].file}" Line ${errs[0].line}: ${errs[0].message}` : ''}` };
  return { top, ports: d.top.ports.map(p => ({ name: p.name, dir: p.dir, width: p.sig?.t?.w ?? p.t?.w ?? 1 })) };
}

/** Project ▸ Exercise…: the project's exercise opened (one of them, picked from a list), or a new one made. */
export async function exerciseDialog() {
  if (!S.project) return;
  const name = S.project.name;
  const all = ((await api.project(name)).fileTree || []).filter(isExerciseFile).sort();
  if (all.length === 1) { await openExercise(all[0]); return; }
  let close;
  const rows = all.map(p => h('button', { type: 'button', class: 'ex-pick', 'data-file': p, 'data-no-i18n': '', onclick: () => close(p) }, p));
  const body = h('div', { class: 'ex-list' }, ...(rows.length ? rows : [h('p', {}, 'This project has no exercise. A new one is made from its top module, its processor\'s program or its bench of several devices.')]));
  const picked = await dialog({ title: 'Exercise', body, width: 460, onOpen: d => { close = d.close; },
    buttons: [{ label: 'New Exercise', value: 'new', primary: !rows.length }, { label: 'Cancel', value: null }] });
  if (picked === 'new') await createExercise(name);
  else if (picked) await openExercise(picked);
}

async function createExercise(name) {
  const { files } = await projectSubmission(name), bench = projectBench(files);
  if (bench?.error) { uiLog(`ERROR: no exercise made: ${bench.error}.`, 'err'); return; }
  if (bench) {
    const file = exerciseFileOf('bench', (await api.project(name)).fileTree || []);
    await api.writeFile(name, file, `${JSON.stringify(newBenchExercise(name, bench), null, 2)}\n`);
    uiLog(`${file}: a new exercise of the project's bench (${devicesText(bench.devices)}), a first visible test to fill in.`, 'ok', { diag: false });
    await openExercise(file);
    return;
  }
  const pg = projectProgram(files);
  if (pg?.error) { uiLog(`ERROR: no exercise made: ${pg.error}.`, 'err'); return; }
  if (pg) {
    const file = exerciseFileOf(pg.node, (await api.project(name)).fileTree || []);
    await api.writeFile(name, file, `${JSON.stringify(newProgramExercise(pg), null, 2)}\n`);
    uiLog(`${file}: a new exercise of ${pg.node}'s program (${pg.board}), a first visible test to fill in.`, 'ok', { diag: false });
    await openExercise(file);
    return;
  }
  const tp = await topPorts(name);
  if (tp.error) { uiLog(`ERROR: no exercise made: ${tp.error}.`, 'err'); return; }
  const file = exerciseFileOf(tp.top, (await api.project(name)).fileTree || []);
  await api.writeFile(name, file, `${JSON.stringify(newExercise(tp), null, 2)}\n`);
  uiLog(`${file}: a new exercise of ${tp.top}, its ports from the top and a first visible test.`, 'ok', { diag: false });
  await openExercise(file);
}

/** Opens the exercise `path` of the project in front. */
export async function openExercise(path) {
  const id = `exercise:${path}`;
  if (findDoc(id)) return openDoc({ id });
  const pj = S.project.name;
  let text;
  try { text = await api.readFile(pj, path); } catch (e) { uiLog(`ERROR: ${path} cannot be read: ${e.message}`, 'err'); return null; }
  // (another project opened meanwhile: not opened in it, #1231, #4764)
  if (S.project?.name !== pj) return null;
  let ex;
  try { ex = JSON.parse(text); } catch (e) { uiLog(`ERROR: ${path} is not JSON (${e.message}): open it as a text file.`, 'err'); return null; }
  return openDoc({ id, path, title: path.split('/').pop(), tooltip: path, icon: 'file', create: (el, doc) => { doc.had = text; return mountExercise(el, doc, path, ex); } });
}

const num = n => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''));

/** The exercise document in `el`: its toolbar, its page, its Properties panel, its status line. */
function mountExercise(el, doc, path, ex) {
  const name = S.project.name;
  let sel = 0, results = null, busy = false;
  const root = h('div', { class: 'asm-editor ex' });
  const btn = (label, title, cmd, onclick) => h('button', { type: 'button', class: 'asm-btn asm-wide', 'data-cmd': cmd, title, onclick }, label);
  const addBtn = btn('Add Test', 'Add a visible test', 'add-test', () => addTest());
  const delBtn = btn('Delete Test', 'Delete the selected test', 'delete-test', () => deleteTest());
  const runBtn = btn('Run Visible Tests', 'Run the visible tests on the project', 'run-visible', () => run(true));
  const line = statusLine();
  root.append(h('div', { class: 'asm-toolbar ex-bar' },
    h('div', { class: 'asm-group' }, addBtn, delBtn),
    h('div', { class: 'asm-group' }, runBtn),
    h('div', { class: 'asm-spacer' }),
    h('div', { class: 'asm-group' }, panelToggle(root, h('button', { type: 'button', class: 'asm-btn asm-wide', 'data-panel': 'props', title: 'Show / hide the Properties panel' }, '☰ Properties'), { key: PROPS_KEY })),
    toolbarMenu([btn('Run All Tests', 'Run every test of the exercise, the hidden ones too', 'run-all', () => run(false)),
      btn('Ports from the Top', 'The exercise\'s top and ports: the project\'s top module\'s; a bench\'s exercise: the project\'s bench', 'ports-from-top', () => portsFromTop()),
      btn('Reference from the Project', 'The exercise\'s reference design: the project\'s design', 'reference-from-project', () => referenceFromProject()),
      btn('Expected from the Reference', 'The selected test\'s expected values: the reference design\'s outputs on a vectors test\'s rows; the levels of the project\'s program or bench at a run test\'s times', 'expected-from-reference', () => expectedOutputs()),
      btn('Export Student Copy', 'Save the exercise without its hidden tests and its reference, for the students', 'student-copy', () => exportStudentCopy(pack)),
      btn('Classroom Template…', 'Save a GitHub Classroom assignment\'s template repository as a zip', 'classroom-template', () => classroomTemplateDialog(pack)),
      btn('Class Results…', 'Open the class\'s results of a teacher\'s run (silinx grade --json)', 'class-results', () => import('./grade-results-view.js').then(m => m.classResultsDialog(ex)))], { title: 'The exercise', btnClass: 'asm-btn' }).el));
  const pack = { name, path, exercise: () => ex };
  const page = h('div', { class: 'ex-page' });
  const side = h('aside', { class: 'ex-side' }, h('div', { class: 'asm-cap' }, 'Properties'));
  root.append(h('div', { class: 'ex-main' }, page, side), line.el);
  el.append(root);
  mountSideFold({ root, side, key: 'silinx.exercise.props.folded' });
  const props = mountExerciseProps(side, { exercise: () => ex, selected: () => ex.tests?.[sel] || null, changed: () => edited() });

  function edited() { results = null; setDirty(doc, true, { user: true }); render(); }
  function render() {
    const L = lang(), tests = Array.isArray(ex.tests) ? ex.tests : [];
    const res = id => results?.tests.find(r => r.id === id);
    const ports = Array.isArray(ex.ports) ? ex.ports : [];
    page.replaceChildren(
      h('h2', { class: 'ex-title', 'data-no-i18n': '' }, localize(ex.title, L) || ex.id || ''),
      h('p', { class: 'ex-statement', 'data-no-i18n': '' }, localize(ex.statement, L)),
      ...(isBench(ex) ? benchRows() : isProgram(ex) ? [h('h3', {}, 'Graded program'), h('table', { class: 'ex-table ex-program' }, h('tr', {}, h('th', {}, 'Board'), ...(ex.program?.runtime ? [h('th', {}, 'Python firmware')] : []), ...(hasBaud(ex.program?.board) ? [h('th', {}, 'Serial port (baud)')] : [])),
        h('tr', {}, h('td', { 'data-no-i18n': '' }, mcuBoard(ex.program?.board)?.name ?? String(ex.program?.board ?? '')), ...(ex.program?.runtime ? [h('td', { 'data-no-i18n': '' }, runtimeName(ex.program))] : []), ...(hasBaud(ex.program?.board) ? [h('td', { class: 'num' }, String(baudOf(ex.program)))] : [])))] : [
      h('h3', {}, 'Ports'),
      h('table', { class: 'ex-table ex-ports' }, h('tr', {}, h('th', {}, 'Port'), h('th', {}, 'Direction'), h('th', {}, 'Width')),
        ...ports.map(p => h('tr', {}, h('td', { 'data-no-i18n': '' }, p.name), h('td', {}, p.dir), h('td', { class: 'num' }, String(p.width)))))]),
      h('h3', {}, 'Tests'),
      h('table', { class: 'ex-table ex-tests' },
        h('tr', {}, h('th', {}, 'Test'), h('th', {}, 'Kind'), h('th', {}, 'Shown'), h('th', {}, 'Points'), h('th', {}, 'Verdict')),
        ...tests.map((x, k) => {
          const r = res(x.id);
          return h('tr', { class: `ex-test${k === sel ? ' current' : ''}`, 'data-test': x.id, onclick: () => { sel = k; render(); props.render(); } },
            h('td', { 'data-no-i18n': '' }, localize(x.title, L) || x.id), h('td', {}, x.kind || ''), h('td', { class: x.visible ? '' : 'ex-hidden' }, x.visible ? 'visible' : 'hidden'),
            h('td', { class: 'num' }, r ? `${num(r.points)} / ${num(r.max)}` : num(pointsOf(x))),
            h('td', { class: `ex-verdict ${r?.verdict || ''}`, title: r?.verdict ? VERDICTS[r.verdict] : '' }, r ? r.verdict || '–' : ''));
        })));
    delBtn.disabled = !tests.length; runBtn.disabled = busy; addBtn.disabled = busy;
    const visible = tests.filter(x => x.visible).length, points = tests.reduce((s, x) => s + pointsOf(x), 0);
    line.set([`${tests.length} test(s), ${visible} visible`, results ? `${num(results.points)} / ${num(results.max)} points` : `${num(points)} points`]);
  }
  // (a bench's devices, #7894)
  function benchRows() {
    const devices = benchProblems(ex.bench).length ? [] : benchDevices(exerciseBench(ex.bench).system);
    return [h('h3', {}, 'Graded bench'), h('table', { class: 'ex-table ex-bench' }, h('tr', {}, h('th', {}, 'Device'), h('th', {}, 'Board')),
      ...devices.map(n => h('tr', { 'data-no-i18n': '' }, h('td', {}, n.id), h('td', {}, deviceBoard(n)))))];
  }
  function addTest() {
    ex.tests = Array.isArray(ex.tests) ? ex.tests : [];
    const ids = new Set(ex.tests.map(x => String(x.id).toLowerCase()));
    let k = ex.tests.length + 1;
    while (ids.has(`test${k}`)) k++;
    if (!isModule(ex)) { ex.tests.push(newRunTest(`test${k}`)); sel = ex.tests.length - 1; props.render(); edited(); return; }
    const ports = Array.isArray(ex.ports) ? ex.ports : [];
    const clock = ex.tests.find(x => x.clock)?.clock;
    ex.tests.push({ id: `test${k}`, visible: true, points: 10, kind: 'vectors', ...(clock && { clock }),
      vectors: `${ports.filter(p => p.dir === 'in' && p.name !== clock).map(p => p.name).join(' ')} | ${ports.filter(p => p.dir !== 'in').map(p => p.name).join(' ')}\n` });
    sel = ex.tests.length - 1;
    props.render();
    edited();
  }
  function deleteTest() {
    if (!ex.tests?.length) return;
    ex.tests.splice(sel, 1);
    sel = Math.max(0, Math.min(sel, ex.tests.length - 1));
    props.render();
    edited();
  }
  const notModule = what => !isModule(ex) && (uiLog(`ERROR: ${what}: ${noModule(ex)}.`, 'err'), true);
  async function portsFromTop() {
    // (a bench's exercise: its bench the project's, as it is now)
    if (isBench(ex)) {
      if (!await saveAll()) return;
      const bench = projectBench((await projectSubmission(name)).files);
      if (!bench || bench.error) { uiLog(`ERROR: no bench taken: ${bench?.error ?? NO_BENCH}.`, 'err'); return; }
      ex.bench = { ...ex.bench, circuit: bench.circuit };
      uiLog(`${path}: the bench of the project, ${devicesText(bench.devices)}.`, 'ok', { diag: false });
      props.render();
      edited();
      return;
    }
    if (notModule('Ports from the Top')) return;
    const tp = await topPorts(name);
    if (tp.error) { uiLog(`ERROR: the ports are not taken from the top: ${tp.error}.`, 'err'); return; }
    Object.assign(ex, { top: tp.top, ports: tp.ports });
    log(`${path}: the top ${tp.top}, ${tp.ports.map(p => `${p.name} (${p.dir}, ${p.width})`).join(', ')}`, 'ok', { diag: false });
    props.render();
    edited();
  }
  const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  // Reference from the Project (#3831): the exercise's reference, the project's design as it is saved (its files by their
  // paths, read when the tests run; a drawing's HDL written in)
  async function referenceFromProject() {
    if (notModule('Reference from the Project')) return;
    if (!await saveAll()) return;
    const { reference, problems } = projectReference(await projectSubmission(name), dir);
    if (problems.length) { for (const m of problems) uiLog(`ERROR: no reference made: ${m}`, 'err'); return; }
    ex.reference = reference;
    uiLog(`${path}: the reference, the project's design: ${reference.files.map(f => f.path).join(', ')}`, 'ok', { diag: false });
    edited();
  }
  // Expected from the Reference (#3831): the selected vectors test's rows filled with the reference's outputs, where its
  // text is (the exercise, or its file beside it)
  async function expectedOutputs() {
    const x = ex.tests?.[sel];
    if (!isModule(ex)) { await expectedLevels(x); return; }
    if (x?.kind !== 'vectors') { uiLog('ERROR: Expected from the Reference fills a vectors test: select one.', 'err'); return; }
    if (!await saveAll()) return;
    const read = await withFileTexts(ex, p => api.readFile(name, p), dir);
    const r = read.problems.length ? { problems: read.problems.map(m => `${path}: ${m}`) } : expectedFromReference(read.exercise, read.exercise.tests[sel]);
    if (r.problems.length) { for (const m of r.problems) uiLog(`ERROR: test ${x.id}: ${m}`, 'err'); return; }
    const file = typeof x.vectors !== 'string' && typeof x.file === 'string' ? (dir ? `${dir}/${x.file}` : x.file) : null;
    if (file) await api.writeFile(name, file, r.text);
    else x.vectors = r.text;
    uiLog(`${file || path}: test ${x.id}, the expected outputs of its ${r.rows} row(s) from the reference.`, 'ok', { diag: false });
    if (!file) { props.render(); edited(); } else { results = null; render(); }
  }
  // (a program's exercise, #7894: the selected run test's pins' levels, those of the project's own program)
  async function expectedLevels(x) {
    if (x?.kind !== 'run') { uiLog('ERROR: Expected from the Reference fills a run test: select one.', 'err'); return; }
    if (busy) return;
    busy = true; render();
    try {
      const bench = isBench(ex), bad = bench ? benchProblems(ex.bench) : programProblems(ex.program);
      if (bad.length) { for (const m of bad) uiLog(`ERROR: ${path}: ${m}`, 'err'); return; }
      if (!await saveAll()) return;
      const fill = bench ? (await import('/core/grade-bench.js')).benchExpected : (await import('/core/grade-program.js')).programExpected;
      const r = await fill(ex, x, await projectSubmission(name), { tools: await programCompilers(l => log(l)), yosys, seconds: limitsOf(ex, x).seconds, matches: matchInWorker, ...(bench && { runs: benchTestInWorker }) });
      if (r.problems.length) { for (const m of r.problems) uiLog(`ERROR: test ${x.id}: ${m}`, 'err'); return; }
      x.expect = r.expect;
      uiLog(`${path}: test ${x.id}, the expected levels of its ${r.pins} pin check(s) from the project's ${bench ? 'bench' : 'program'}.`, 'ok', { diag: false });
      for (const m of r.unmet) uiLog(`WARNING: test ${x.id}: the project's ${bench ? 'bench' : 'program'}: ${m}`, 'warn');
      props.render(); edited();
    } catch (e) { uiLog(`ERROR: test ${x.id}: ${e.message}`, 'err'); } finally { busy = false; render(); }
  }
  // (the equivalence tests' Yosys, as Verify Equivalence's: the page's worker, #3217)
  const yosys = async (...a) => (await (await import('./emulator-yosys.js')).emulatorYosys(api.standalone))(...a);
  async function run(visible) {
    if (busy) return;
    busy = true; render();
    try {
      if (!await saveAll()) return;   // (as Check Syntax: the documents saved first, the exercise too)
      const R = startRun({ process: visible ? 'Run Visible Tests' : 'Run All Tests', source: 'check', of: ` (${path})`, run: `Tests of ${path}` });   // (its lines its own, #4749; the two runs' one run: either replaces the other's messages, #9332)
      // (its files beside it, as silinx grade reads them: from the project, the exercise's folder)
      const read = await withFileTexts(ex, p => api.readFile(name, p), dir);
      const problems = [...read.problems.map(m => `${path}: ${m}`), ...exerciseProblems(read.exercise, path)];
      if (problems.length) { for (const m of problems) R.log(`ERROR: ${m}`, 'err'); R.log('Process "Run Tests" failed: the exercise has problems.', 'err', { diag: false }); return; }
      const full = read.exercise;
      const run = testsOf(full, { visible });
      const vectors = {};
      for (const x of run.filter(y => y.kind === 'reference')) {
        const v = referenceVectors(full, x);
        if (v.problems.length) { for (const m of v.problems) R.log(`ERROR: test ${x.id}: ${m}`, 'err'); R.log('Process "Run Tests" failed: the exercise has problems.', 'err', { diag: false }); return; }
        vectors[x.id] = v;
      }
      const sub = await projectSubmission(name);
      const r = summarize(full, name, await gradeTests(full, sub, { visible, vectors, exerciseUnits: exerciseUnitNames(full), synthesize: browserSynthesize(full, { name, file: path }), yosys, matches: matchInWorker, first: firstInWorker, runs: benchTestInWorker,
        tools: !isModule(full) ? await programCompilers(l => R.log(l)) : {} }), { visible });
      results = r;
      for (const l of textReport(r, { teacher: true }).trimEnd().split('\n')) R.log(l, /^\s*(-|WARNING|Compile|Interface)/.test(l) ? 'warn' : '', { diag: /WARNING/.test(l) });
      R.log(`Process "${visible ? 'Run Visible Tests' : 'Run All Tests'}" completed: ${num(r.points)} / ${num(r.max)} points.`, r.verdict === 'AC' ? 'ok' : 'warn', { diag: false });
    } catch (e) { R.log(`ERROR: ${e.message}`, 'err'); }
    finally { busy = false; render(); }
  }
  const off = onLanguageChange(() => { render(); props.render(); });
  render();
  props.render();
  for (const m of exerciseProblems(ex, path)) uiLog(`WARNING: ${m}`, 'warn');
  root.dataset.ready = '1';
  return {
    exercise: () => ex, run,
    save: async (opts) => {
      if (!await (await import('./docs-written.js')).saveText(doc, path, `${JSON.stringify(ex, null, 2)}\n`, opts)) return { refused: true };   // (#9329)
      setDirty(doc, false);
    },
    destroy: () => off(),
  };
}
