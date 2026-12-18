// Find in Project (#1430): one search across every source of the project, the toolbar's Find (Ctrl+Shift+F): its
// HDL, constraints, test benches and data files (their lines), and the drawings' texts (names, labels, expressions,
// notes of the schematics, state machines, truth tables, Petri nets); its results by file, a click opening the place.
// Replace (one result, or all of them) in the text sources, a command of the project's history: Edit ▸ Undo (and its
// toast's Undo) puts them back; an HDL generated from a drawing is found but replaced in its drawing (its results open
// it). No title (the tab's), its counts in its status line, its messages in the console (docs/UI-GUIDELINES.md, #8602).
// Matching: core/find.js.

import { h, toast, runAction } from './ui.js';
import { api } from './api.js';
import { S, app, findDoc, openDoc, openFile, setDirty, projectUndo } from './app.js';
import { logInfo, logError } from './console.js';
import { statusLine } from './status-line.js';
import { findPattern, findPaths, findInProject, replaceInText } from '/core/find.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';

/** The project's texts to search: [{ path, text, drawing, generated }], the open editors' as they are. */
async function projectTexts() {
  const pj = S.project;
  // (the project's files: its sources, its drawings (not in its files' list), its constraints)
  const out = [];
  for (const { path, drawing } of findPaths(filesState.fileTree || [], pj.files || [], pj.constraints)) {
    if (drawing) { const t = designState.viewTexts?.[path]; if (t != null) out.push({ path, text: t, drawing: true }); continue; }
    const text = await textOf(path);
    if (text == null) continue;
    out.push({ path, text, drawing: false, generated: !!designState.hdlToSch?.[path] });
  }
  return out;
}
/** A text source's text: its open editor's, as it is, else the project's. */
async function textOf(path) {
  const ed = findDoc(`file:${path}`)?.editor;
  const text = ed ? ed.getValue() : designState.sources.find(s => s.path === path)?.text;
  if (text != null) return text;
  try { return await api.readFile(S.project.name, path); } catch { return null; }
}

/** Opens Find in Project (with the text selected in the editor in front, when there is one). */
export function openFindInProject() {
  if (!S.project) { logInfo('Open a project first'); return; }
  const sel = docsState.active?.editor?.getSelection?.() || '';
  const d = openDoc({ id: 'find', title: 'Find in Project', icon: 'find', create: el => mountFind(el) });
  if (sel && !/\n/.test(sel)) d.setText?.(sel);
  d.focus?.();
}

function mountFind(el) {
  const input = (cls, ph) => h('input', { type: 'text', class: cls, placeholder: ph, spellcheck: 'false', autocomplete: 'off' });
  const find = input('fp-find', 'Text to find'), rep = input('fp-replace', 'Replacement');
  const box = (cls, label) => { const c = h('input', { type: 'checkbox', class: cls }); return [c, h('label', { class: 'fp-opt' }, c, ` ${label}`)]; };
  const [mc, mcL] = box('fp-case', 'Match case'), [ww, wwL] = box('fp-word', 'Whole word'), [rx, rxL] = box('fp-regex', 'Regular expression');
  const btn = (label, act, run) => h('button', { type: 'button', class: 'btn', 'data-act': act, onclick: run }, label);
  const results = h('div', { class: 'fp-results' }), line = statusLine('fp-status-line');
  // (the searches done, the tests': a search ended, its results and its status line written)
  const root = h('div', { class: 'page fp', 'data-searches': '0' },
    h('div', { class: 'fp-row' }, h('label', {}, 'Find:'), find, btn('Find', 'find', () => run())),
    h('div', { class: 'fp-row' }, h('label', {}, 'Replace with:'), rep, btn('Replace All', 'replace-all', () => replace())),
    h('div', { class: 'fp-row fp-opts' }, mcL, wwL, rxL), results);
  el.append(h('div', { class: 'fp-doc' }, root, line.el));
  const opts = () => ({ text: find.value, matchCase: mc.checked, word: ww.checked, regex: rx.checked });
  let last = [];
  const searched = (fields = []) => { line.set(fields); root.dataset.searches = String(+root.dataset.searches + 1); };
  find.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
  for (const c of [mc, ww, rx]) c.addEventListener('change', () => find.value && run());

  async function run() {
    const { re, error } = findPattern(opts());
    results.replaceChildren();
    last = [];
    if (error) { logError(`Invalid regular expression: ${error}`); searched(); return; }
    if (!re) { searched(); return; }
    await app.saveAll?.();
    last = findInProject(await projectTexts(), re);
    const n = last.reduce((s, f) => s + f.hits.length, 0);
    for (const f of last) results.append(fileResults(f));
    searched([{ text: n ? `${n} result(s) in ${last.length} file(s)` : 'No results', cls: 'fp-count' }]);
  }
  const mark = (text, col, length) => [text.slice(0, col - 1), h('mark', {}, text.slice(col - 1, col - 1 + length)), text.slice(col - 1 + length)];
  function fileResults(f) {
    const head = h('div', { class: 'fp-file', 'data-path': f.path }, h('span', { class: 'fp-path', 'data-no-i18n': '' }, f.path), ` (${f.hits.length})`,
      f.generated ? h('span', { class: 'fp-note' }, ' generated from its drawing: replace in the drawing') : null);
    const rows = f.hits.map(m => {
      const where = f.drawing ? m.where : `${m.line}:${m.col}`;
      const r = h('div', { class: 'fp-hit', title: f.drawing ? 'Open the drawing' : 'Open at this line' },
        h('span', { class: 'fp-where', 'data-no-i18n': '' }, where), h('code', { 'data-no-i18n': '' }, ...mark(m.text, m.col, m.length)),
        !f.drawing && !f.generated ? h('button', { type: 'button', class: 'btn fp-one', title: 'Replace this one', onclick: e => { e.stopPropagation(); replace(f, m); } }, 'Replace') : null);
      r.addEventListener('click', () => (f.drawing ? import('./drawings.js').then(d => d.openView(f.path)) : openFile(f.path, m.line, m.col)));
      return r;
    });
    return h('div', { class: 'fp-group' }, head, ...rows);
  }

  // Replace All (`one`: that result only) in the text sources not generated from a drawing: a command of the project's
  // history, which Edit ▸ Undo puts back (#8602)
  async function replace(file = null, one = null) {
    const { re } = findPattern(opts());
    if (!re) return;
    if (!file) await run();
    // (a result of a search before the file changed, an Undo's: searched again, nothing replaced)
    else if (await textOf(file.path) !== file.text) { logInfo('The file changed since the search: its results found again'); await run(); return; }
    let done = null;
    await runAction('Replace in Project', async () => { done = await replaceIn(file, one, re); });
    if (!done) return;
    toast(`${done.count} replacement(s) in ${done.files} file(s)`, 'ok', 10000, { label: 'Undo', run: () => projectUndo().then(() => find.value && run()) });
    await run();
  }
  async function replaceIn(file, one, re) {
    const targets = (file ? [file] : last).filter(f => !f.drawing && !f.generated);
    const before = {};
    let count = 0;
    for (const f of targets) {
      let text;
      if (one) {
        const sub = replaceInText(f.text.slice(one.index, one.index + one.length), findPattern(opts()).re, rep.value, { regex: rx.checked });
        text = f.text.slice(0, one.index) + sub.text + f.text.slice(one.index + one.length);
        count += sub.count;
      } else {
        const r = replaceInText(f.text, re, rep.value, { regex: rx.checked });
        text = r.text; count += r.count;
      }
      if (text === f.text) continue;
      before[f.path] = f.text;
      await write(f.path, text);
    }
    if (!Object.keys(before).length) return null;
    await app.reloadProject(false);
    return { count, files: Object.keys(before).length };
  }
  async function write(path, text) {
    await api.writeFile(S.project.name, path, text);
    const d = findDoc(`file:${path}`);
    if (d?.editor) { d.editor.setValue(text); d.editor.markClean?.(); setDirty(d, false); }
  }
  return { setText: t => { find.value = t; run(); }, focus: () => setTimeout(() => find.focus(), 0), onActivate: () => setTimeout(() => find.focus(), 0) };
}
