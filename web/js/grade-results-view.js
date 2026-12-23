// The class's results of an exercise as a document (#3864, core/grade-class.js): a teacher's run's JSON (`silinx grade
// --json`, `silinx classroom grade --json`), opened by the Exercise document's ⋮ menu's Class Results… (a file picked
// from the computer) or from the Files (a grades.json, a <name>.grades.json). As every viewer (docs/UI-GUIDELINES.md):
// its toolbar (Export CSV), the tests (the class's weakest first: how many students each Accepted, its most frequent
// other verdict), the students (each test's verdict and points; a click puts the student's report in the console), the
// similar submissions when the run compared them (#9244: the pairs, their files to look at, the designs too small to tell;
// Export Similarity CSV, a file apart from the results', which may go to the students), its
// status line (the students, the Accepted, the mean). The file is untrusted: checked as results, its texts shown as
// text (data-no-i18n), its CSV's cells escaped.
import { h, dialog, downloadText } from './ui.js';
import { api } from './api.js';
import { S, findDoc, openDoc } from './app.js';
import { log, uiLog } from './console.js';
import { statusLine } from './status-line.js';
import { parseResults, classSummary, classCsv } from '/core/grade-class.js';
import { similarityCsv } from '/core/similarity.js';
import { textReport } from '/core/grade-report.js';
import { VERDICTS } from '/core/grade-format.js';

const pc = r => `${Math.round(r * 100)}%`;

/** Opens the results `text` (of the file `file`) as a document; `ex`: the exercise, for its tests' order (or null). */
function openResults(file, text, ex = null) {
  const r = parseResults(text, file);
  if (r.problems.length) { for (const m of r.problems) uiLog(`ERROR: ${m}`, 'err'); return null; }
  const id = `results:${file}`;
  if (findDoc(id)) return openDoc({ id });
  return openDoc({ id, title: file.split('/').pop(), tooltip: file, icon: 'file', create: el => mountResults(el, file, r, ex) });
}

/** A results file of the project, from the Files. */
export async function openResultsFile(path) {
  const pj = S.project.name;
  let text;
  try { text = await api.readFile(pj, path); } catch (e) { uiLog(`ERROR: ${path} cannot be read: ${e.message}`, 'err'); return null; }
  // (another project opened meanwhile: not opened in it, #1231, #4764)
  if (S.project?.name !== pj) return null;
  return openResults(path, text);
}

/** Class Results…: a results file picked from the computer, opened. */
export async function classResultsDialog(ex) {
  const input = h('input', { type: 'file', accept: '.json,application/json', 'data-field': 'file' });
  const body = h('div', { class: 'ex-template' },
    h('p', {}, 'The class\'s results of a teacher\'s run: the JSON that silinx grade --json or silinx classroom grade --json writes.'),
    h('label', { class: 'ex-field' }, h('span', {}, 'Results file'), input));
  const pj = S.project?.name;
  const ok = await dialog({ title: 'Class Results', body, width: 480, buttons: [{ label: 'Open', value: true, primary: true }, { label: 'Cancel', value: null }] });
  const f = input.files?.[0];
  if (!ok || !f) return null;
  const text = await f.text();
  if (S.project?.name !== pj) return null;   // (another project opened meanwhile, #4764)
  return openResults(f.name, text, ex);
}

function mountResults(el, file, { results, similarity }, ex) {
  const s = classSummary(results, ex);
  const root = h('div', { class: 'asm-editor ex ex-results' });
  const line = statusLine();
  const csvBtn = h('button', { type: 'button', class: 'asm-btn asm-wide', 'data-cmd': 'export-csv', title: 'Save the results as a CSV, one row per student', onclick: () => exportCsv() }, 'Export CSV');
  const simBtn = similarity && h('button', { type: 'button', class: 'asm-btn asm-wide', 'data-cmd': 'export-similarity', title: 'Save the similar submissions as a CSV, one row per pair', onclick: () => exportSimilarity() }, 'Export Similarity CSV');
  const verdict = (v, pts) => h('td', { class: `ex-verdict ${v || ''}`, title: v ? VERDICTS[v] : 'not run' }, v ? `${v}${pts === undefined ? '' : ` ${pts}`}` : '–');
  const page = h('div', { class: 'ex-page' },
    h('h3', {}, 'Tests, the weakest first'),
    h('table', { class: 'ex-table ex-class-tests' },
      h('tr', {}, h('th', {}, 'Test'), h('th', {}, 'Shown'), h('th', {}, 'Points'), h('th', {}, 'Accepted'), h('th', {}, 'Most often')),
      ...s.weakest.map(t => h('tr', { 'data-test': t.id },
        h('td', { 'data-no-i18n': '' }, t.title), h('td', { class: t.visible ? '' : 'ex-hidden' }, t.visible ? 'visible' : 'hidden'), h('td', { class: 'num' }, String(t.max)),
        h('td', { class: 'num' }, `${t.accepted} / ${t.graded} (${pc(t.rate)})`),
        t.other ? h('td', { class: `ex-verdict ${t.other}`, title: VERDICTS[t.other] || 'not run' }, `${t.other} (${t.counts[t.other]})`) : h('td', {}, '')))),
    h('h3', {}, 'Students'),
    h('table', { class: 'ex-table ex-class-students' },
      h('tr', {}, h('th', {}, 'Student'), h('th', {}, 'Points'), h('th', {}, 'Verdict'), ...s.tests.map(t => h('th', { 'data-no-i18n': '', title: t.title }, t.id))),
      ...s.students.map(x => h('tr', { class: 'ex-test', 'data-student': x.submission, onclick: () => report(x.submission) },
        h('td', { 'data-no-i18n': '' }, x.submission), h('td', { class: 'num' }, `${x.points} / ${x.max}`), verdict(x.verdict),
        ...s.tests.map(t => (x.tests[t.id] ? verdict(x.tests[t.id].verdict, x.tests[t.id].points) : h('td', {}, '')))))),
    ...(similarity ? similarSection(similarity) : []));
  root.append(h('div', { class: 'asm-toolbar ex-bar' }, h('div', { class: 'asm-group' }, csvBtn, simBtn), h('div', { class: 'asm-spacer' })), h('div', { class: 'ex-main' }, page), line.el);
  el.append(root);
  line.set([`${s.count} student(s)`, `${s.accepted} Accepted`, `mean ${s.mean} / ${s.max} points`]);
  // (a student's report, as silinx grade prints it: the console's)
  function report(name) {
    const r = results.find(x => x.submission === name);
    root.querySelectorAll('.ex-class-students tr.current').forEach(t => t.classList.remove('current'));
    root.querySelector(`.ex-class-students tr[data-student="${CSS.escape(name)}"]`)?.classList.add('current');
    for (const l of textReport(r, { teacher: true }).trimEnd().split('\n')) log(l, /^\s*(-|WARNING|Compile|Interface)/.test(l) ? 'warn' : '', { diag: false });
  }
  function exportCsv() {
    const name = `${file.split('/').pop().replace(/\.json$/i, '')}.csv`;
    downloadText(name, classCsv(results, s), 'text/csv');
    uiLog(`${name}: the results of ${s.count} student(s), one row per student.`, 'ok', { diag: false });
  }
  function exportSimilarity() {
    const name = `${file.split('/').pop().replace(/\.json$/i, '')}.similarity.csv`;
    downloadText(name, similarityCsv(similarity), 'text/csv');
    uiLog(`${name}: ${similarity.pairs.length} pair(s) of similar submissions, a hint to look at, not a verdict.`, 'ok', { diag: false });
  }
  root.dataset.ready = '1';
  return { destroy: () => {} };
}

// the similar submissions (#9244, core/similarity.js): the pairs, the most similar first; those too small to tell, those not compared
// (a drawing's kind as the interface names it, translated; a language's name is not)
const KINDS = { 'state diagram': 'State diagram', 'ASM chart': 'ASM chart', 'Petri net': 'Petri net', schematic: 'Schematic', circuit: 'Circuit' };
function similarSection(sim) {
  const raw = { 'data-no-i18n': '' }, names = (label, list) => (list.length ? [h('tr', {}, h('th', {}, label), h('td', raw, list.join(', ')))] : []);
  const rest = [...names('Too small to tell', sim.small), ...names('Not compared', sim.failed.map(f => `${f.submission} (${f.reason})`))];
  return [h('h3', {}, 'Similar submissions: a hint to look at, not a verdict'),
    h('table', { class: 'ex-table ex-similar' },
      h('tr', {}, h('th', {}, 'Student'), h('th', {}, 'Similar to'), h('th', {}, 'Similarity'), h('th', {}, 'Compared'), h('th', {}, 'Files to compare')),
      ...(sim.pairs.length ? sim.pairs.map(p => h('tr', {}, h('td', raw, p.a), h('td', raw, p.b), h('td', { class: 'num' }, `${p.score}%`), Object.hasOwn(KINDS, p.kind) ? h('td', {}, KINDS[p.kind]) : h('td', raw, p.kind),
        h('td', raw, ...p.files.map(f => h('div', {}, `${f.a} ~ ${f.b} (${f.score}%)`))))) : [h('tr', {}, h('td', { colspan: 5 }, `none of ${sim.threshold}% or more`))])),
    ...(rest.length ? [h('table', { class: 'ex-table ex-similar-rest' }, ...rest)] : [])];
}
