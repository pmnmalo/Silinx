// Project ▸ Merge Contribution… and Undo Merge (#4206; the merge: core/project-merge.js, core/merge-apply.js, on the
// server or in the browser's back end): another person's copy of the project (its folder, or a .zip of it) merged into
// the open project. Its first window picks the contribution (#8841: one Contribution: row, Import Project…'s chooser,
// web/js/project-chooser.js: Choose…'s Folder… or .zip file…, or either dropped on the row; what was chosen shown,
// the Silinx project found in it said, another software's or none refused: core/project-merge.js contributionProject,
// the MCP's contribution tool's); the second lists the files that differ, what the merge
// does with each (taken, kept, removed, merged by its objects, made again from its drawing) and, for each conflict,
// Mine or Theirs (a drawing's per object, silinx.json's per field), with a file's Compare (the window closes, the
// comparison opens, and the console's line opens the window again, the choices made kept). A text file both sides
// changed is merged by its lines (#4214): its conflicts per hunk in the merge view (web/js/merge-view.js: Merge Lines…,
// the window closed, then the merge, or the window again when other conflicts are left), or the whole file Mine or
// Theirs; a file renamed on one side has its changes merged into the new one. Every message goes to the
// console (docs/UI-GUIDELINES.md): the warnings, what was merged, Undo Merge's button. The contribution's texts and
// names are someone else's: shown as text only.
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { appText, trustAction } from './console.js';
// (Merge Contribution's lines: the collaboration's, under Design, #4729)
import { collabLog } from './collab-log.js';
import { S } from './app.js';
import { reloadProject } from './project.js';
import { saveAll } from './processes.js';
import { field, zipFolderSelection } from './wizards.js';
import { projectChooser, zipNames } from './project-chooser.js';
import { contributionProject } from '/core/project-merge.js';
import { DRAWING_RE } from '/core/drawing-merge.js';
import { applyChanges } from './project-watch.js';
import { filesState } from './state-files.js';

const STATES = {
  theirs: 'Changed there: taken', added: 'Added there: taken', removed: 'Removed there: removed', mine: 'Changed here: kept',
  merged: 'Changed on both sides: merged by its objects', generated: 'Made again from its drawing', conflict: 'Changed on both sides: choose',
  lines: 'Changed on both sides: merged by its lines', renamed: 'Renamed: its changes merged into the new file',
};
const stateOf = f => (f.state === 'merged' && !DRAWING_RE.test(f.path) ? 'lines' : f.state);
const textChoice = v => ['mine', 'theirs', 'both'].includes(v) || (!!v && typeof v === 'object' && typeof v.text === 'string');
const folderName = files => (files[0]?.webkitRelativePath || '').split('/')[0];
const err = text => collabLog(`ERROR: Merge Contribution: ${text}`, 'err', { draw: appText });
const key = s => s.replace(/[^\w-]/g, '_');

// the contribution of the files picked or dropped: a .zip's entries (none inflated), its Silinx project found in them
async function pickedContribution(files) {
  const zf = files.find(f => /\.zip$/i.test(f.name));
  if (!zf) return { error: `${files[0].name}: not a .zip (choose the contribution's folder or its .zip)` };
  try { return contributionProject(await zipNames(zf)); } catch (e) { return { error: `${zf.name}: not a zip Silinx reads (${e.message})` }; }
}

/** Project ▸ Merge Contribution…: the contribution picked, compared, the conflicts chosen, merged. */
export async function mergeContributionDialog() {
  if (!S.project) return null;
  // what was chosen (a folder's files, each its webkitRelativePath, or the files picked), the project found in it
  let chosen = { folder: [], files: [] }, found = null, turn = 0, logged = null;
  const info = h('div', { class: 'hint merge-found', style: { minHeight: '16px' } });
  const compareBtn = { label: 'Compare', primary: true, value: true, disabled: true, validate: () => !!found && !found.error };
  // what was found: said in the window, a refusal in the console too (once), Compare enabled for a Silinx project
  const said = r => {
    found = r;
    info.textContent = r.error || r.found;
    if (compareBtn.el) compareBtn.el.disabled = !!r.error;
    if (r.error && r.error !== logged) err(r.error);
    logged = r.error || null;
  };
  const chooser = projectChooser(async ({ folder, files }) => {
    const mine = ++turn;
    chosen = { folder: folder || [], files: files || [] };
    // (Compare disabled while what was chosen is read: a zip's entries)
    found = null;
    if (compareBtn.el) compareBtn.el.disabled = true;
    if (folder) return said(contributionProject(folder.map(f => f.webkitRelativePath || f.name)));
    const r = await pickedContribution(files);
    if (mine === turn) said(r);
  });
  chooser.setFiles({ label: '.zip file…', accept: '.zip', multiple: false });
  const r = await dialog({
    title: 'Merge Contribution', width: 600,
    body: h('div', {},
      h('div', { class: 'hint' }, 'Merge another person\'s copy of this project into it: its folder, or a .zip of it (File ▸ Export Project (.zip)…, Silinx): choose it, or drop it on the Contribution row. What only one side changed is taken; for what both changed, you choose.'),
      h('div', { class: 'form-grid', style: { marginTop: '10px' } }, ...field('Contribution:', chooser.el)),
      info),
    buttons: [compareBtn, { label: 'Cancel', value: null }],
  });
  if (!r) return null;
  const dir = chosen.folder, zf = chosen.files.find(f => /\.zip$/i.test(f.name));
  let zip, label;
  try {
    if (dir.length) { const z = await zipFolderSelection(dir, 'silinx'); zip = z.blob; label = `the folder '${folderName(dir)}'`; } else { zip = zf; label = zf.name; }
  } catch (e) { err(e.message); return null; }
  return mergeWith(zip, label, {});
}

// the comparison's window, then the merge (choices: those made before, when the window opens again from the console)
async function mergeWith(zip, label, choices) {
  const name = S.project?.name;
  if (!name) return null;
  if (!await saveAll()) return null;
  let p;
  try { p = await api.mergePreview(name, zip); } catch (e) { err(e.message); return null; }
  for (const w of p.warnings) collabLog(`WARNING: Merge Contribution: ${w}.`, 'warn');
  if (!p.files.length && !p.project.length) { collabLog(`Merge Contribution: ${label} holds nothing that differs from '${name}'.`, 'info'); return null; }
  const picked = structuredClone(choices);
  const errLine = h('div', { class: 'hint merge-error', style: { minHeight: '16px' } });
  const radio = (group, side, set, now) => h('label', { class: `merge-side merge-${side}` },
    h('input', { type: 'radio', name: key(group), value: side, checked: now === side, onchange: () => { set(side); errLine.textContent = ''; } }), ` ${side === 'mine' ? 'Mine' : 'Theirs'} `);
  let compareAsked = null, linesAsked = false, close = null;
  const rowOf = (f) => {
    const choice = [];
    if (f.state === 'conflict' && f.conflicts?.length) {
      const obj = () => (picked[f.path] && typeof picked[f.path] === 'object' ? picked[f.path] : (picked[f.path] = {}));
      choice.push(h('ul', { class: 'merge-objects', style: { paddingLeft: '16px', margin: '2px 0' } }, ...f.conflicts.map(c => h('li', { class: 'merge-object', 'data-id': c.id },
        h('span', {}, `${c.label} (mine ${c.mine}, theirs ${c.theirs})`), ' ',
        ...['mine', 'theirs'].map(s => radio(`merge-${f.path}-${c.id}`, s, v => { obj()[c.id] = v; }, picked[f.path]?.[c.id]))))));
    } else if (f.state === 'conflict' && f.hunks?.length) {
      // (a text file's same lines: Merge Lines… per hunk, or the whole file Mine or Theirs)
      const done = picked[f.path] && typeof picked[f.path] === 'object' && f.hunks.every(x => textChoice(picked[f.path][x.id]));
      choice.push(' ', h('span', { class: 'merge-hunks' }, done ? `${f.hunks.length} conflict(s) of lines merged` : `${f.hunks.length} conflict(s) of lines`), ' ',
        h('button', { type: 'button', class: 'btn merge-lines', onclick: () => { linesAsked = true; close?.(); } }, 'Merge Lines…'), ' ',
        ...['mine', 'theirs'].map(s => radio(`merge-${f.path}`, s, v => { picked[f.path] = v; }, picked[f.path])));
    } else if (f.state === 'conflict') choice.push(' ', ...['mine', 'theirs'].map(s => radio(`merge-${f.path}`, s, v => { picked[f.path] = v; }, picked[f.path])));
    const compare = h('button', { type: 'button', class: 'btn merge-compare', onclick: () => { compareAsked = f.path; close?.(); } }, 'Compare');
    return h('tr', { class: `merge-file merge-${f.state}`, 'data-path': f.path },
      h('td', { 'data-no-i18n': '', style: { paddingRight: '10px', verticalAlign: 'top' } }, f.path), h('td', {}, h('span', { class: 'merge-state' }, STATES[stateOf(f)]), ...(f.renamedTo || f.rename ? [' ', h('span', { class: 'hint merge-rename', 'data-no-i18n': '' }, f.renamedTo ? `→ ${f.renamedTo}` : `← ${f.rename.from}`)] : []), ...choice), h('td', { style: { verticalAlign: 'top' } }, compare));
  };
  const fields = p.project.map(c => h('tr', { class: 'merge-file merge-field', 'data-field': c.field },
    h('td', { 'data-no-i18n': '' }, `silinx.json: ${c.field}`),
    h('td', {}, h('span', {}, `mine ${JSON.stringify(c.mine)}, theirs ${JSON.stringify(c.theirs)}`), ' ',
      ...['mine', 'theirs'].map(s => radio(`merge-field-${c.field}`, s, v => { (picked['silinx.json'] ||= {})[c.field] = v; }, picked['silinx.json']?.[c.field]))), h('td', {})));
  const hunksOf = path => p.files.find(f => f.path === path)?.hunks;
  const left = () => p.left.reduce((n, x) => {
    const v = x.field ? picked['silinx.json']?.[x.field] : x.id ? picked[x.path]?.[x.id] : picked[x.path];
    if (v === 'mine' || v === 'theirs') return n;
    // (a text file's hunks chosen in the merge view)
    if (!x.id && v && typeof v === 'object' && hunksOf(x.path)) return n + hunksOf(x.path).filter(c => !textChoice(v[c.id])).length;
    return n + 1;
  }, 0);
  const res = await dialog({
    title: 'Merge Contribution', width: 780,
    body: h('div', {},
      h('div', { class: 'hint merge-summary' }, p.threeWay
        ? `Through their common ancestor: ${p.files.length} file(s) differ, ${p.left.length} conflict(s) to choose.`
        : `With no common ancestor: each file that differs is a choice (${p.left.length}).`),
      h('div', { style: { maxHeight: '50vh', overflow: 'auto', marginTop: '8px' } }, h('table', { class: 'merge-files', style: { borderCollapse: 'collapse', width: '100%' } }, h('tbody', {}, ...p.files.map(rowOf), ...fields))),
      errLine),
    buttons: [{ label: 'Merge', primary: true, value: () => picked,
      validate: () => { const n = left(); if (!n) return true; errLine.textContent = `Choose Mine or Theirs for ${n} conflict(s) more.`; return false; } },
    { label: 'Cancel', value: null }],
    onOpen: (o) => { close = () => o.close(null); },
  });
  if (compareAsked) return compareOne(p, compareAsked, zip, label, picked);
  if (linesAsked) return mergeLines(p, zip, label, picked, () => left());
  if (!res) return null;
  return merge(name, zip, label, res);
}

// the text files' conflicts in the merge view, the window closed: then the merge, or the window again (other conflicts
// left, or the view cancelled), the choices kept
async function mergeLines(p, zip, label, picked, left) {
  const files = p.files.filter(f => f.hunks?.length);
  const { openMergeView } = await import('./merge-view.js');
  const given = Object.fromEntries(files.filter(f => picked[f.path] && typeof picked[f.path] === 'object').map(f => [f.path, picked[f.path]]));
  const r = await openMergeView({ key: `contribution:${S.project?.name}`, title: 'Merge Contribution (lines)', files: files.map(f => ({ path: f.path, ...f.merge })),
    labels: { mine: 'Mine (this project)', theirs: 'Theirs (the contribution)' }, action: 'Merge', choices: given });
  if (!r) return mergeWith(zip, label, picked);
  Object.assign(picked, r);
  return left() ? mergeWith(zip, label, picked) : merge(S.project?.name, zip, label, picked);
}

// a file's Compare, the window closed; the console's line opens it again, the choices kept
async function compareOne(p, path, zip, label, picked) {
  const f = p.files.find(x => x.path === path);
  const { openCompare } = await import('./drawing-diff-view.js');
  await openCompare(path, { label: 'This project', text: f.mine }, { label, text: f.theirs });
  collabLog(`Merge Contribution: ${path} compared with ${label}.`, 'info', { action: { label: 'Merge Contribution…', run: () => mergeWith(zip, label, picked) } });
  return null;
}

async function merge(name, zip, label, resolve) {
  let r;
  try { r = await api.mergeContribution(name, zip, resolve, label); } catch (e) { err(e.message); return null; }
  // (the merge's line with Undo Merge's button; the project made untrusted: its line with Trust Project's, as when it opens)
  const lines = r.untrusted ? r.lines.slice(0, -1) : r.lines;
  lines.forEach((l, i) => (l.startsWith('WARNING') ? collabLog(l, 'warn', { draw: appText }) : collabLog(l, 'ok', i === lines.length - 1 && r.taken.length ? { action: { label: 'Undo Merge', run: () => undoMerge() } } : undefined)));
  if (r.untrusted) collabLog(r.lines.at(-1), 'info', { action: trustAction(name) });
  if (S.project?.name === name) {
    const changes = [...r.written, ...r.regenerated].map(f => ({ path: f, kind: filesState.diskTree?.includes(f) ? 'changed' : 'added' })).concat([...r.removed, ...(r.renamed || []).map(x => x.from)].map(f => ({ path: f, kind: 'removed' })), (r.renamed || []).map(x => ({ path: x.to, kind: 'added' })));
    if (api.standalone) await applyChanges({ project: name, changes });
    await reloadProject();
  }
  return r;
}

/** Project ▸ Undo Merge: the project as it was before its last merge (refused when it changed since: said). */
export async function undoMerge() {
  if (!S.project) return null;
  const name = S.project.name;
  if (!await saveAll()) return null;
  let r;
  try { r = await api.undoMerge(name); } catch (e) { collabLog(`ERROR: Undo Merge: ${e.message}`, 'err'); return null; }
  const { undoMergeLines } = await import('/core/merge-undo.js');
  for (const l of undoMergeLines(name, r)) collabLog(l, l.startsWith('WARNING') ? 'warn' : 'ok');
  if (S.project?.name === name) {
    if (api.standalone) await applyChanges({ project: name, changes: [...r.restored.map(f => ({ path: f, kind: 'changed' })), ...r.removed.map(f => ({ path: f, kind: 'removed' }))] });
    await reloadProject();
  }
  return r;
}
