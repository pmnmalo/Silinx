// A project's history (#3195, server/git.js gitLog / gitShow): File ▸ History… lists its commits, newest first (the
// hash, the date, the author, the message, the files each changed); a file of a commit opens as it was then, read only,
// in a document of its own: the project's editor in its read-only mode, the notice at the right end of its toolbar
// (docs/UI-GUIDELINES.md, "A read-only view"). Compare (#3197, web/js/drawing-diff-view.js): a file of a commit against
// the commit before, a drawing by its objects, any other file by its lines; two commits ticked (#9240): the files that
// differ between them, each compared the same way, the older commit on the left (core/git-compare.js).
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { S, findDoc, activateDoc, openDoc } from './app.js';
import { createEditor } from './editor.js';
import { gitRun, logGitError } from './git.js';
import { shortCommit, stateWord, betweenWord } from '/core/git-messages.js';
import { compareCommits } from '/core/git-compare.js';
import { C_RE, langOfPath } from '/core/file-kinds.js';

const langOf = p => (C_RE.test(p) ? 'c' : langOfPath(p));   // (core/file-kinds.js, #4733)
const day = iso => String(iso || '').slice(0, 10);

/** A file of the project as it was in a commit: read only, in a document of its own (one per commit and file). */
async function openFileAt(commit, path, date = '') {
  const id = `git:${commit}:${path}`;
  const old = findDoc(id);
  if (old) { activateDoc(old); return old; }
  const run = gitRun('Open File');
  let r;
  try { r = await api.gitShow(S.project.name, commit, path); } catch (e) { logGitError(e, run); return null; }
  const name = `${path.split('/').pop()} @ ${shortCommit(commit)}`;
  const lang = langOf(path);
  return openDoc({
    id, title: name, tooltip: `${path}, as it was in the commit ${shortCommit(commit)}`, icon: ['vhdl', 'verilog', 'ucf'].includes(lang) ? lang : 'file',
    create(el, d) {
      const banner = h('span', { class: 'gen-banner read-only' }, `Read-only, as it was in the commit ${shortCommit(commit)}${date ? ` (${day(date)})` : ''}`);
      const host = h('div', { class: 'editor-host' });
      el.append(h('div', { class: 'editor-bar' }, banner), host);   // (no path: the tab's tooltip's, #8603)
      d.editor = createEditor(host, { text: r.text, lang, path: name, readOnly: true });
      el.append(d.editor.status);   // (its status line, #2763)
      d.gitAt = { commit, path };
      return { destroy: () => d.editor.destroy() };
    },
  });
}

/** File ▸ History…: the project's commits; a file of one opens as it was. */
export async function historyDialog() {
  if (!S.project) return null;
  const run = gitRun('History');
  let log;
  try { log = await api.gitLog(S.project.name, 200); } catch (e) { logGitError(e, run); return null; }
  let picked = null, compare = null, close = null;
  const parentOf = c => log[log.indexOf(c) + 1]?.commit || null;
  const fileItem = (c, f) => h('li', {},
    f.state === 'deleted'
      ? h('span', { 'data-no-i18n': '' }, f.path)
      : h('a', { href: '#', 'data-path': f.path, 'data-no-i18n': '', onclick: e => { e.preventDefault(); picked = { commit: c.commit, path: f.path, date: c.date }; close?.(); } }, f.path),
    ` (${stateWord(f.state)}) `,
    h('a', { href: '#', class: 'git-compare', 'data-path': f.path, onclick: e => { e.preventDefault(); compare = { commit: c.commit, parent: parentOf(c), path: f.path }; close?.(); } }, 'Compare'));
  const two = log.length > 1 ? twoCommits(log, run, c => { compare = c; close?.(); }) : null;
  const commitRow = c => h('li', { class: 'git-commit', 'data-commit': c.commit },
    h('div', { class: 'git-commit-head' }, two?.box(c), h('code', { 'data-no-i18n': '' }, shortCommit(c.commit)), ` ${day(c.date)} `,
      h('span', { class: 'git-author', 'data-no-i18n': '' }, c.author), ': ', h('span', { class: 'git-subject', 'data-no-i18n': '' }, c.message)),
    h('ul', { class: 'git-files' }, ...c.files.map(f => fileItem(c, f))));
  await dialog({
    title: 'History', width: 640,
    body: h('div', {},
      h('div', { class: 'hint' }, log.length ? `${log.length} commit(s), the newest first: a file opens as it was then, read only.` : 'No commit yet.'),
      two?.el,
      h('ul', { class: 'git-history', style: { maxHeight: '420px', overflow: 'auto', paddingLeft: '0', listStyle: 'none' } }, ...log.map(commitRow))),
    buttons: [{ label: 'Close', value: null, primary: true }],
    onOpen: ({ close: c }) => { close = () => c(null); },
  });
  if (compare) return compareAt(compare);
  return picked ? openFileAt(picked.commit, picked.path, picked.date) : null;
}

/** Two commits of History… compared (#9240): each commit's tick box (box(c)), at most two ticked (a third one unticks the
 *  first ticked), and the list of the files that differ between them (el), the older commit first whichever was ticked
 *  first; Compare on one calls onCompare({ parent (the older), commit, path }). */
function twoCommits(log, run, onCompare) {
  const boxes = new Map();
  let picks = [], seq = 0;
  const hint = 'Tick two commits to compare a file between them.';
  const el = h('div', { class: 'git-between' }, h('div', { class: 'hint' }, hint));
  const show = (text, ...more) => el.replaceChildren(h('div', { class: 'hint' }, text), ...more);
  async function draw() {
    const mine = ++seq;
    if (picks.length < 2) { show(hint); return; }
    // (the log's newest is first)
    const [newer, older] = log.filter(c => picks.includes(c));
    const pair = `${shortCommit(older.commit)} (${day(older.date)}) to ${shortCommit(newer.commit)} (${day(newer.date)})`;
    show(`Comparing ${pair}…`);
    let files;
    try { ({ files } = await api.gitBetween(S.project.name, older.commit, newer.commit)); } catch (e) {
      logGitError(e, run);
      if (mine === seq) show('These two commits could not be compared: the console says why.');
      return;
    }
    if (mine !== seq) return;   // (others ticked meanwhile)
    show(files.length ? `${files.length} file(s) differ from ${pair}:` : `No file differs from ${pair}.`,
      h('ul', { class: 'git-files', style: { maxHeight: '160px', overflow: 'auto' } }, ...files.map(f => h('li', { 'data-state': f.state }, h('span', { 'data-no-i18n': '' }, f.path), ' ', h('span', { class: 'git-state' }, `(${betweenWord(f)})`), ' ',
        h('a', { href: '#', class: 'git-compare', 'data-path': f.path, onclick: e => { e.preventDefault(); onCompare({ commit: newer.commit, parent: older.commit, path: f.path }); } }, 'Compare')))));
  }
  const box = c => {
    const b = h('input', { type: 'checkbox', class: 'git-pick', title: 'Compare this commit with another', 'aria-label': 'Compare this commit with another', onchange: () => {
      picks = b.checked ? [...picks, c] : picks.filter(x => x !== c);
      if (picks.length > 2) boxes.get(picks.shift()).checked = false;
      draw();
    } });
    boxes.set(c, b);
    return b;
  };
  return { el, box };
}

// a file's text in a commit (null: not there)
const textAt = (commit, path) => (commit ? api.gitShow(S.project.name, commit, path).then(r => r.text, e => { if (e.status === 404) return null; throw e; }) : Promise.resolve(null));

/** Compare a file of a commit with an older one: the commit before (none: the file is new), or another ticked in
 *  History… (#9240); a file renamed between the two with what it was. */
async function compareAt({ commit, parent, path }) {
  const run = gitRun('Compare');
  const name = S.project.name;
  let c;
  try { c = await compareCommits({ between: (x, y) => api.gitBetween(name, x, y), show: (x, p) => api.gitShow(name, x, p) }, parent, commit, path); } catch (e) { logGitError(e, run); return null; }
  const { openCompare } = await import('./drawing-diff-view.js');
  const was = !parent ? 'before the first commit' : c.from !== c.path ? `as ${c.from} was in the commit ${shortCommit(parent)}` : `as it was in the commit ${shortCommit(parent)}`;
  return openCompare(c.path, { text: c.a, label: was }, { text: c.b, label: `as it was in the commit ${shortCommit(commit)}` });
}

/** Compare a file of the project as it is now with the last commit. */
export async function compareNow(path) {
  const run = gitRun('Compare');
  let last, a, b;
  try {
    last = (await api.gitLog(S.project.name, 1))[0]?.commit || null;
    a = await textAt(last, path);
    b = await api.readFile(S.project.name, path).catch(() => null);
  } catch (e) { logGitError(e, run); return null; }
  const { openCompare } = await import('./drawing-diff-view.js');
  return openCompare(path, { text: a, label: last ? `as it was in the commit ${shortCommit(last)}` : 'before the first commit' }, { text: b, label: 'as it is now' });
}
