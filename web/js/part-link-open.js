// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part's link opened (#6394, phase 5): the address's #part=… (core/part-link.js) at start-up or given to a Silinx
// already running (web/js/link-hash.js). The hash cleared (a reload does not open it again), the package read and
// checked (a link that does not decode or whose part the check refuses: said in the console, nothing kept), then shown
// in a dialog as text only (its number, name, what it does, where it comes from, its licence) with the user's choice:
// added to their library or to the open project (web/js/circuit-part-packages.js addLinkedPart: checked again, a part of
// the same id replaced once confirmed), or nothing. Nothing of it runs or is put in the page as markup.
import { h, dialog } from './ui.js';
import { S } from './app.js';
import { appLog } from './console.js';

const say = (text, cls = 'info') => appLog(text, cls, { action: [] });

/** Opens the part's link in `hash` (the address's by default): true once its part was added, else false. */
export async function openPartLink(hash = location.hash) {
  history.replaceState(null, '', location.pathname + location.search);
  const [{ readPartLink }, { partSummary }] = await Promise.all([import('/core/part-link.js'), import('/core/part-package.js')]);
  let r;
  try { r = await readPartLink(hash); } catch (e) { say(`ERROR: Open a part's link: ${e.message}.`, 'err'); return false; }
  const p = r.part, row = (k, v) => (v ? h('tr', {}, h('th', {}, k), h('td', { 'data-no-i18n': '' }, v)) : null);
  const choice = await dialog({
    title: 'A Part from a Link', width: 520,
    body: h('div', {}, h('div', { class: 'hint' }, 'This link gives a part with its own behaviour, as data: it was checked as an import checks it. Add it to your library, or to the open project?'),
      h('table', { class: 'part-link-info', style: { marginTop: '8px' } }, row('Part number', p.number), row('Name', p.name), row('Behaviour', partSummary(p)),
        row('Description', p.description), row('Source', p.source), row('Author', p.author), row('Licence', p.licence))),
    buttons: [{ label: 'Add to Your Library', primary: true, value: 'library' }, ...(S.project ? [{ label: 'Add to the Project', value: 'project' }] : []), { label: 'Cancel', value: null }],
  });
  if (!choice) { say('Open a part\'s link: cancelled.'); return false; }
  const P = await import('./circuit-part-packages.js');
  return !!(await P.addLinkedPart(r.text, p, choice));
}
