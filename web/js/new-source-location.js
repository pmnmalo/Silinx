// New Source's Location and More options (#7592, the maintainer's; out of new-source.js, #405): the Location a list of the
// project's places (core/source-places.js), not a path typed: the bench's (the root's src/, sim/), each device's folder
// and the folders it holds, the Library's (lib/); a guided lab's labs/; a microcontroller's program, a PS's in its node's
// folder only; its default the kind's folder of the place the dialog opened at; New folder… one more in the folder chosen.
// More options, folded, its Language: the place's by default, another for a device's source ("Mais opções"), folded again
// each time the dialog opens.
import { h, promptDlg } from './ui.js';
import { S } from './app.js';
import { field } from './wizards.js';
import { treeName } from './i18n.js';
import { newSourcePlace, systemDevices } from './design-system.js';
import { sourcePlaces, placeOf as placeOfFolder } from '/core/source-places.js';
import { deviceViews } from '/core/source-types.js';
import { deviceSub, deviceDir } from '/core/import-source.js';
import { filesState } from './state-files.js';

const NEW_FOLDER = '\u0000new';

/**
 * The Location field: { loc (its select), fill(type, folder) (the type's places, `folder` chosen, else the kind's default),
 * place() (the place of the folder chosen), kind() (its kind of device: the dialog's when none), onChange(fn) }. `at` the
 * place the dialog opened at (newSourcePlace's, or null), `device` its kind of device, `design` a design and simulation
 * project, `dirOf(type)` the type's default folder, `langOf(type)` its default HDL, `ownOnly(type)` a type kept in the
 * dialog's own place (a microcontroller's program, a PS's), `type()` the type now.
 */
export function locationField({ at, device, design, dirOf, langOf, ownOnly, type }) {
  const placesFor = t => {
    if (!t) return [];
    // (its group named by its folder, as a device's)
    if (t.dir === 'labs') return [{ id: t.dir, label: t.dir, base: t.dir, location: t.dir, kind: device }];
    const own = { id: at?.node ?? 'device', label: at?.node ?? deviceDir(S.project) ?? S.project.name, base: at?.node ?? deviceDir(S.project) ?? '', location: dirOf(t), kind: device, lang: langOf(t) };
    if (ownOnly(t) || design) return [own];
    const place = (id, label) => { const p = newSourcePlace(t.dir, id); return p ? { id, label, base: id === 'bench' ? '' : p.location.split('/')[0], location: p.location, kind: p.kind ?? id, lang: p.lang } : null; };
    // (the devices of hardware, their drawings' gate-level views: a System's FPGA nodes, a design's; a single device's
    // folder; the bench first, the Library last)
    const devs = systemDevices().map(id => place(id, id)).filter(p => p && deviceViews(p.kind).gates);
    const single = !devs.length && deviceDir(S.project) ? [{ id: deviceDir(S.project), label: deviceDir(S.project), base: deviceDir(S.project), location: deviceSub(S.project, t.dir), kind: 'fpga', lang: null }] : [];
    return [place('bench', treeName('Bench')), ...devs, ...single, place('lib', treeName('Library'))].filter(Boolean);
  };
  const loc = h('select', {});
  let placeAt = [];
  const changed = new Set();
  const fill = (t, want) => {
    const places = placesFor(t), opts = sourcePlaces(places, filesState.fileTree || []);
    // (a folder given, a wizard's < Back's or one made before: kept in the list)
    if (want && !opts.some(o => o.value === want)) { const p = placeOfFolder(places, want); opts.push({ value: want, place: p?.id ?? places[0]?.id, label: p?.label ?? places[0]?.label ?? '' }); }
    loc.replaceChildren();
    for (const p of places) {
      const group = h('optgroup', { label: p.label });
      for (const o of opts.filter(x => x.place === p.id)) group.append(h('option', { value: o.value, 'data-no-i18n': '' }, `${o.value}/`));
      if (group.childElementCount) loc.append(group);
    }
    loc.append(h('option', { value: NEW_FOLDER }, 'New folder…'));
    loc.value = want && opts.some(o => o.value === want) ? want : opts[0]?.value ?? '';
    loc.dataset.was = loc.value;
    placeAt = places;
  };
  // (the place of the folder chosen: its kind and language; none chosen yet: the dialog's)
  const place = () => placeOfFolder(placeAt, loc.value) ?? placeAt[0] ?? null;
  loc.addEventListener('change', async () => {
    if (loc.value === NEW_FOLDER) {
      // New folder…: one in the folder chosen before (a name the page refuses beside its fields on Next >, as a location
      // typed before: newSourceRefusal, #6271)
      const was = loc.dataset.was, base = was || place()?.location || '';
      const name = (await promptDlg('New Folder', `New folder in ${base}/:`, ''))?.trim().replace(/^\/+|\/+$/g, '');
      if (!name) { loc.value = was; return; }
      fill(type(), `${base}/${name}`);
    }
    loc.dataset.was = loc.value;
    for (const fn of changed) fn();
  });
  return { loc, fill, place, kind: () => place()?.kind ?? device, onChange: fn => changed.add(fn) };
}

/** More options, folded: { button, body, show() (shown for a device's source only: the bench's and the Library's have no
 *  language of their own, #7483) }, its Language `langSel`; `kind()` the kind of device of the place chosen. */
export function moreOptions(langSel, kind) {
  const body = h('div', { class: 'more-options-body', hidden: true }, ...field('Language:', langSel));   // (a grid of its own: not the page's fields)
  const button = h('button', { type: 'button', class: 'more-options', 'aria-expanded': 'false' }, h('span', { class: 'more-options-twisty', 'aria-hidden': 'true' }, '▸'), h('span', {}, 'More options'));
  button.addEventListener('click', () => {
    body.hidden = !body.hidden;
    button.setAttribute('aria-expanded', String(!body.hidden));
    button.firstChild.textContent = body.hidden ? '▸' : '▾';
  });
  const show = () => { button.hidden = kind() !== 'fpga'; if (button.hidden) body.hidden = true; };
  return { button, body, show };
}
