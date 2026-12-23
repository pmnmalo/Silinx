// Automatic grading (#3192): a submission's result (core/grade.js summarize) as a short text report for its student,
// and many submissions' results as a CSV (one row per submission). A hidden test's report gives its verdict and
// points only (to the teacher, its messages too), never the expected values. Isomorphic.
import { localize } from './grade-format.js';
import { verdictName, messageText, wordsOf } from './grade-text.js';

const num = n => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''));

// a visible test's first difference: the rows around it, as a small table of the inputs, expected and obtained
function windowLines({ window: w }, words) {
  const head = `      ${words.cycle}  ${[...w.inputs, ...w.outputs.map(o => `${o} (${words.compared})`)].join('  ')}`;
  return [head, ...w.rows.map(r => `      ${String(r.cycle).padStart(words.cycle.length)}  ${[...r.in, ...r.expected.map((e, j) => `${e} / ${r.obtained?.[j] ?? '?'}${r.obtained && e !== r.obtained[j] && [...e].some((c, i) => c !== '-' && c !== r.obtained[j][i]) ? ' <' : ''}`)].join('  ')}`)];
}

/** The text report of a result: the total, the design's messages, then a line per test (with its messages and, for a
 *  visible one, its first difference). A hidden test's line is its verdict and points only, whatever its verdict: its
 *  messages (a Runtime Error's are the design's own report lines, which can print the test's inputs) are the teacher's,
 *  only when `teacher` (the teacher's own console: silinx grade, the Results document, the Exercise document's run).
 *  `lang`: its language (#9726: the MCP's; the page's console, silinx grade and the Classroom's issue are English), the tests'
 *  titles in it from the exercise `ex`. */
export function textReport(r, { teacher = false, lang = 'en', ex = null } = {}) {
  const words = wordsOf(lang), said = m => messageText(m, lang);
  const lines = [`${r.submission}: ${num(r.points)} / ${num(r.max)} ${words.points} (${lang === 'en' ? r.verdictName : verdictName(r.verdict, lang)})${r.visible ? `, ${words.visible}` : ''}`];
  if (r.design.verdict) lines.push(`  ${verdictName(r.design.verdict, lang)}:`, ...r.design.messages.map(m => `    ${said(m)}`));
  for (const w of r.design.warnings || []) lines.push(`  ${words.warning}: ${said(w)}`);
  for (const t of r.tests) {
    const v = t.verdict ? `${t.verdict} ${verdictName(t.verdict, lang)}` : words.notRun;
    const title = (lang !== 'en' && localize(ex?.tests?.find(x => x.id === t.id)?.title, lang)) || t.title;
    lines.push(`  ${t.verdict === 'AC' ? '+' : '-'} ${t.id}${title && title !== t.id ? ` (${title})` : ''}: ${v}, ${num(t.points)} / ${num(t.max)}${t.visible ? '' : ` [${words.hidden}]`}`);
    if (r.design.verdict) continue;
    if (!t.visible && (!teacher || t.verdict === 'WA')) continue;   // (a hidden test: its verdict only; its expected values never)
    for (const m of t.messages) lines.push(`      ${said(m)}`);
    if (t.visible && t.detail?.window) lines.push(...windowLines(t.detail, words));
  }
  return `${lines.join('\n')}\n`;
}

const cell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) || /^[=+\-@\t]/.test(s) ? `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"` : s; };

/** Rows of cells as a CSV's text. */
export const csvRows = rows => `${rows.map(row => row.map(cell).join(',')).join('\n')}\n`;

/** The CSV of many results of one exercise: submission, points, max, verdict, then each test's verdict and points.
 *  A cell a spreadsheet would read as a formula (=, +, -, @) is quoted and starts with an apostrophe. */
export function csvReport(results, ex) {
  const ids = ex.tests.filter(t => results.some(r => r.tests.some(x => x.id === t.id))).map(t => t.id);
  const head = ['submission', 'points', 'max', 'verdict', ...ids.flatMap(id => [id, `${id} points`])];
  const rows = results.map(r => [r.submission, num(r.points), num(r.max), r.verdict,
    ...ids.flatMap(id => { const t = r.tests.find(x => x.id === id); return t ? [t.verdict || '', num(t.points)] : ['', '']; })]);
  return csvRows([head, ...rows]);
}
