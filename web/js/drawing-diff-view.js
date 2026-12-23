// Compare (#3197): a file between two versions, in a document of its own. A drawing (core/drawing-merge.js diffDrawings)
// side by side in its editor's read-only mode, the older on the left, the newer on the right: what was removed marked
// on the left, what was added on the right, what was moved or changed on both; its counts at the right of the toolbar
// (docs/UI-GUIDELINES.md). An HDL file (or any text) side by side by lines (core/text-diff.js sideBySide). It opens
// from History… (a file of a commit against the commit before, or between two commits, #9240) and from Commit… (a changed file against the last
// commit).
import { h } from './ui.js';
import { adoptStyle } from './adopt-style.js';
import { statusLine } from './status-line.js';
import { findDoc, activateDoc, openDoc } from './app.js';
import { diffDrawings, drawingKind } from '/core/drawing-merge.js';
import { sideBySide } from '/core/text-diff.js';

// the drawings whose editors have a read-only mode, and the attribute their objects carry in the drawing
const VIEWS = {
  sch: { mount: async (host, model, banner) => { const { mountSchEditor } = await import('./sch-editor.js'); const { schModules } = await import('./drawings.js'); const ed = mountSchEditor(host, { doc: model, modules: await schModules(), readOnly: true }); ed.setBanner?.(banner); return ed; }, attr: () => 'data-id' },
  fsm: { mount: async (host, model, banner) => (await import('./fsm-editor.js')).mountFsmEditor(host, { model, readOnly: true, banner }), attr: coll => (coll === 'transitions' ? 'data-trans' : 'data-state') },
  asm: { mount: async (host, model, banner) => (await import('./asm-editor.js')).mountAsmEditor(host, { model, readOnly: true, banner }), attr: coll => (coll === 'edges' ? 'data-edge' : 'data-node') },
};

/** The marks of a drawing's diff, as a style sheet for the two panes (scoped by their classes): it holds through the
 *  editors' redrawing. An object's key is the compared file's text: it reaches the selectors through CSS.escape. */
function diffStyle(kind, d) {
  const attr = VIEWS[kind]?.attr;
  if (!attr) return '';
  const sel = (side, list) => list.map(x => `.diff-${side} [${attr(x.coll)}="${CSS.escape(String(x.key))}"]`).join(',\n');
  const rules = [];
  if (d.removed.length) rules.push(`${sel('before', d.removed)} { filter: drop-shadow(0 0 3px var(--diff-removed)) drop-shadow(0 0 1px var(--diff-removed)); }`);
  if (d.added.length) rules.push(`${sel('after', d.added)} { filter: drop-shadow(0 0 3px var(--diff-added)) drop-shadow(0 0 1px var(--diff-added)); }`);
  const both = [...d.changed, ...d.moved];
  if (both.length) rules.push(`${sel('before', both)},\n${sel('after', both)} { filter: drop-shadow(0 0 3px var(--diff-changed)) drop-shadow(0 0 1px var(--diff-changed)); }`);
  return rules.join('\n');
}

/** Compare a file between two versions: before / after { text, label } (text null: the file was not there). */
export async function openCompare(path, before, after) {
  const id = `diff:${path}:${before.label}:${after.label}`;
  const old = findDoc(id);
  if (old) { activateDoc(old); return old; }
  const kind = drawingKind(path);
  const name = path.split('/').pop();
  let a = null, b = null;
  if (kind && VIEWS[kind]) {
    try { a = before.text == null ? null : JSON.parse(before.text); b = after.text == null ? null : JSON.parse(after.text); } catch { a = b = null; }
  }
  const drawing = kind && VIEWS[kind] && (a || b) && !(before.text != null && !a) && !(after.text != null && !b);
  return openDoc({
    id, title: `${name} (compare)`, tooltip: `${path}: ${before.label} and ${after.label}`, icon: drawing ? ({ sch: 'schematic', fsm: 'fsm', asm: 'asm' })[kind] : 'file',
    create(el, d) {
      d.compare = { path, before: before.label, after: after.label };
      return drawing ? drawingPanes(el, d, kind, a, b, before, after) : textPanes(el, d, before, after);
    },
  });
}

function drawingPanes(el, d, kind, a, b, before, after) {
  const diff = diffDrawings(a || {}, b || {});
  d.diff = diff;
  // (no bar above the editors' toolbars: each one's notice at its right end; the counts, in their colours, which are the
  // marks', in the compare's status line, its last line, #8603)
  const line = statusLine('diff-status');
  line.set([{ text: `${diff.added.length} added`, cls: 'diff-key-added' }, { text: `${diff.removed.length} removed`, cls: 'diff-key-removed' },
    { text: `${diff.moved.length + diff.changed.length + diff.props.length} moved or changed`, cls: 'diff-key-changed' }]);
  const pane = (side, model, v) => {
    const host = h('div', { class: `doc-body diff-pane diff-${side}` });
    if (!model) host.append(h('div', { class: 'hint diff-none' }, side === 'before' ? 'Not there yet.' : 'Deleted.'));
    return { host, model, banner: h('span', { class: 'gen-banner read-only' }, `Read-only, ${v.label}`) };
  };
  const L = pane('before', a, before), R = pane('after', b, after);
  // (the marks' colours a constructed sheet, removed with the view: the page's policy applies no <style> it did not
  // ship, #6926)
  const unstyle = adoptStyle(diffStyle(kind, diff));
  el.append(h('div', { class: 'diff-split' }, L.host, R.host), line.el);
  const eds = [];
  for (const p of [L, R]) if (p.model) VIEWS[kind].mount(p.host, p.model, p.banner).then(ed => eds.push(ed));
  return { destroy: () => { unstyle(); eds.forEach(ed => ed.destroy?.()); } };
}

function textPanes(el, d, before, after) {
  const rows = sideBySide(before.text ?? '', after.text ?? '');
  const changed = rows.filter(r => r.op !== '=').length;
  const cell = (c, cls) => [h('td', { class: 'diff-ln' }, c ? String(c.line) : ''), h('td', { class: `diff-code ${cls}`, 'data-no-i18n': '' }, c ? c.text : '')];
  // (the two sides' names their columns' heads; the toolbar its read-only notice alone, no path: the tab's; the count in
  // its status line, #8603)
  const head = h('thead', {}, h('tr', {}, ...[before, after].map(v => h('th', { colspan: '2', class: 'diff-side' }, v.label))));
  const table = h('table', { class: 'diff-text' }, head, h('tbody', {}, ...rows.map(r => h('tr', { class: `diff-row diff-${{ '=': 'same', '-': 'removed', '+': 'added', '~': 'changed' }[r.op]}` },
    ...cell(r.left, r.op === '=' ? '' : 'diff-old'), ...cell(r.right, r.op === '=' ? '' : 'diff-new')))));
  const line = statusLine('diff-status');
  line.set([{ text: `${changed} line(s) changed`, cls: 'diff-counts' }]);
  el.append(h('div', { class: 'editor-bar diff-bar' }, h('span', { class: 'gen-banner read-only' }, 'Read-only')), h('div', { class: 'doc-body diff-scroll' }, table), line.el);
  d.textDiff = { changed };
  return {};
}
