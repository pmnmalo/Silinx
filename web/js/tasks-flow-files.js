// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Implementation tab's files (#8388: Design's; Implement's Files page before, a tab beside its Processes, #4609; Emulate's
// too until #8051): above its Processes, the files of that flow beside the design (#4622; the sources are the Design
// page's): the project's constraints and the memory images (core/flow-files.js), under the top module when the project has
// one (#4651). A double-click opens a file, its menu is the file's. A design and simulation project has none.

import { h } from './ui.js';
import { icon } from './icons.js';
import { designKind } from './project-kind-flag.js';
import { flowFiles } from '../../core/flow-files.js';
import { filesState } from './state-files.js';
import { fileKind } from './file-kind-icons.js';
import { designState } from './state-design.js';

let app = null;
let fileMenu = null;   // (design.js's fileContextMenu, once loaded)

/** The flow's files of the Implementation tab, its lists the panels' .task-flow-files (#task-impl-files). */
export function mountFlowFiles(a) {
  app = a;
  // (design.js loaded now, not imported: tasks.js loads in Node too, test/tool-descriptors.test.js, #4843; the menu then
  // opened in the right-click itself, #4827)
  import('./design.js').then(d => { fileMenu = d.fileContextMenu; }, () => {});
  renderFlowFiles();
}

/** The flow's files drawn again (the project's files changed): web/js/design.js's renderHierarchy calls it. The files under
 *  the top module's row, as the ISE style's Implementation view (#4591); with no top, on their own (#4651). */
export function renderFlowFiles() {
  const S = app?.S;
  for (const ul of document.querySelectorAll('.task-flow-files')) {
    const files = S?.project && !designKind() ? flowFiles(S.project, filesState.fileTree || []) : [];
    ul.hidden = !files.length;
    const top = files.length && S.project.top ? S.project.top : '';
    const topFile = top ? (designState.modules || []).find(m => m.name.toLowerCase() === top.toLowerCase())?.file || '' : '';
    const key = [top, topFile, ...files.map(f => f.path)].join();
    if (ul.dataset.key === key && ul.childElementCount === (top ? 1 : files.length)) continue;
    ul.dataset.key = key;
    const rows = files.map(({ path, kind }) => {
      const k = fileKind(path, { memory: true });   // (its kind's icon and tip, as the Design pane's rows, #6126)
      const row = h('div', { class: 'row', 'data-file': path, 'data-kind': kind, title: k.tip }, h('span', { class: 'twisty' }), icon(k.icon),
        h('span', { class: 'lbl', 'data-no-i18n': '', title: path }, path.split('/').pop()));   // (its path its name's tip, not after it, #7586)
      pick(ul, row, () => open(path), e => menu(e, path));
      return h('li', {}, row);
    });
    if (!top) { ul.replaceChildren(...rows); continue; }
    const sub = h('ul', {}, rows);
    const tw = h('span', { class: 'twisty' }, '▾');
    tw.addEventListener('click', e => { e.stopPropagation(); sub.hidden = !sub.hidden; tw.textContent = sub.hidden ? '▸' : '▾'; });
    tw.addEventListener('dblclick', e => e.stopPropagation());
    // (its file its tip, as the Design pane's module rows', #7576, #7586)
    const row = h('div', { class: 'row top-mod', 'data-module': top, ...(topFile ? { title: topFile } : {}) }, tw, icon('moduleTop'), h('span', { class: 'lbl', 'data-no-i18n': '' }, top));
    pick(ul, row, () => (topFile ? open(topFile) : tw.click()), topFile ? e => menu(e, topFile) : null);
    ul.replaceChildren(h('li', {}, row, sub));
  }
}
// (a row: selected by a click, opened by a double-click, its menu the file's)
function pick(ul, row, onOpen, onMenu) {
  row.addEventListener('click', () => { for (const r of ul.querySelectorAll('.row.sel')) r.classList.remove('sel'); row.classList.add('sel'); });
  row.addEventListener('dblclick', onOpen);
  row.addEventListener('contextmenu', e => { e.preventDefault(); row.click(); onMenu?.(e); });
}
const open = path => app.openFile(path);
// (opened in the right-click itself, as the Design pane's rows', not a module load later)
const menu = (e, path) => (fileMenu ? fileMenu(e, path) : import('./design.js').then(d => d.fileContextMenu(e, path)));
