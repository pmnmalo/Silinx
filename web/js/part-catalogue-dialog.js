// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The Parts panel's Parts Catalogue… (#6563, core/part-catalogue.js): Silinx's online catalogue of part packages, its
// index pinned in Silinx; its parts listed and searched (their number, name, category, behaviour and licence), the one
// picked fetched and read as any package (its file's bytes the index's), its info shown, then added to the project or
// saved to your library as Import Part… does (web/js/circuit-part-packages.js: the same checks and messages; the MCP's
// part_libraries packages and import_part catalogue_part). Its files are fetched by the browser from GitHub's raw files
// (they send CORS headers) at the pinned commit; what fails is said in the console. Its names are shown as text.
import { h, dialog } from './ui.js';
import { appLog } from './console.js';
import { readCatalogue, cataloguePart, searchCatalogue } from '/core/part-catalogue.js';
import { partSummary, partTests, testSummary } from '/core/part-package.js';

const say = (text, cls = 'info') => appLog(text, cls, { action: [] });
// (a pinned file, by the browser: GitHub's raw files send CORS headers)
async function browserFile(url) {
  const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
}
let catalogue = null;   // (the pinned index, read once a page)

/** Parts Catalogue…: a part picked, its package and where it goes: { text, part, into } or null. */
export async function catalogueDialog() {
  try { catalogue ??= await readCatalogue(browserFile); } catch (e) { say(`ERROR: The parts catalogue was not read: ${e.message}.`, 'err'); return null; }
  let picked = null, seq = 0;
  const search = h('input', { type: 'search', class: 'part-cat-search', placeholder: 'Search: number, name, category…', 'aria-label': 'Search the catalogue', spellcheck: 'false' });
  const list = h('div', { class: 'part-cat-list', role: 'listbox', 'aria-label': 'Parts' });
  const info = h('div', { class: 'part-cat-info' }, h('div', { class: 'hint' }, 'Pick a part: its info, then add it to the project or save it to your library.'));
  const buttons = [{ label: 'Add to Project', primary: true, value: 'project', disabled: true, attrs: { 'data-act': 'project' } },
    { label: 'Save to Your Library', value: 'library', disabled: true, attrs: { 'data-act': 'library' } }, { label: 'Cancel', value: null }];
  const enable = (on) => { for (const b of buttons.slice(0, 2)) if (b.el) b.el.disabled = !on; };
  const row = (k, v) => (v ? h('tr', {}, h('th', {}, k), h('td', { 'data-no-i18n': '' }, v)) : null);
  async function pick(e, el) {
    for (const x of list.children) x.classList.toggle('sel', x === el);
    picked = null;
    enable(false);
    const n = ++seq;
    info.replaceChildren(h('div', { class: 'hint' }, 'Reading the part…'));
    let r;
    try { r = await cataloguePart(browserFile, e); } catch (x) {
      if (n !== seq) return;
      info.replaceChildren();
      say(`ERROR: The catalogue's part ${e.id} was not read: ${x.message}.`, 'err');
      return;
    }
    if (n !== seq) return;
    picked = r;
    const p = r.part, t = partTests(p);
    info.replaceChildren(h('div', { class: 'part-cat-title', 'data-no-i18n': '' }, `${p.number} — ${p.name}`),
      p.description ? h('div', { class: 'part-cat-desc', 'data-no-i18n': '' }, p.description) : null,
      h('table', { class: 'circ-info-rows' }, row('Behaviour', `${partSummary(p)}${testSummary(t)}`), row('Category', p.category), row('Revision', p.revision), row('Author', p.author),
        row('Licence', p.licence), row('Source', p.source)));
    enable(true);
  }
  const show = () => {
    const found = searchCatalogue(catalogue, search.value);
    list.replaceChildren(...found.map((e) => {
      const el = h('div', { class: 'part-cat-row', role: 'option', tabindex: '0', 'data-part': e.id },
        h('span', { class: 'part-cat-number', 'data-no-i18n': '' }, e.number), h('span', { class: 'part-cat-name', 'data-no-i18n': '' }, e.name),
        h('span', { class: 'part-cat-meta', 'data-no-i18n': '' }, [e.category, e.licence].filter(Boolean).join(' · ')));
      el.addEventListener('click', () => pick(e, el));
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(e, el); } });
      return el;
    }));
    if (!found.length) list.append(h('div', { class: 'hint' }, 'No part matches the search.'));
  };
  search.addEventListener('input', show);
  show();
  const into = await dialog({ title: 'Parts Catalogue', width: 640, className: 'part-cat-dlg', body: h('div', { class: 'part-cat' }, search, h('div', { class: 'part-cat-panes' }, list, info)),
    buttons, onOpen: () => search.focus() });
  return into && picked ? { ...picked, into } : null;
}
