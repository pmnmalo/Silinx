// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Export Project (.zip)…'s Tiny Tapeout (chip) (#11129): the window shown once the module is checked, with what its project
// needs from its author (the title, the author, the description, the top module's name, the tiles, the licence) and the pin of each
// port's bit. Kept per viewer, never in the project: the author's name is no part of it. The files: core/tiny-tapeout.js, as
// the MCP's export_chip. Silinx submits nothing.
import { S } from './app.js';
import { prefKey } from './prefs.js';
import { t } from './i18n.js';
import { dialog, h } from './ui.js';
import { fieldError } from './verify.js';
import { field, select } from './wizards.js';
import { LICENCES, PUBLIC_NOTE, TILES, bitsOf, defaultPins, pinsFor, projectOf } from '/core/tiny-tapeout.js';

const KEY = prefKey('silinx.tiny-tapeout'), MOST = 20;   // (the designs whose values are kept)
const kept = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
function keep(design, { author, licence, ...own }) {
  const designs = { ...kept().designs };
  delete designs[design];
  try { localStorage.setItem(KEY, JSON.stringify({ author, licence, designs: Object.fromEntries([...Object.entries(designs), [design, own]].slice(-MOST)) })); } catch { /* this page only */ }
}
const PIN_LABEL = { rst_n: 'rst_n', '!rst_n': 'rst_n, inverted' };

/** The window, for a checked design's `plan`: projectOf's answer once Export is pressed, null when it is cancelled. A design with
 *  too many ports: its error, with no window. */
export async function tinyTapeoutDialog(plan) {
  const first = defaultPins(plan);
  if (first.error) return { errors: [first.error], notes: [], files: [] };
  const design = `${S.project?.name ?? ''}/${plan.top}`, all = kept(), old = all.designs?.[design] ?? {}, err = fieldError();
  const text = (name, value, attrs = {}) => h('input', { type: 'text', 'data-field': `tt-${name}`, value: value ?? '', ...attrs });
  const choice = (name, options, value) => { const el = select(options, options.some(([v]) => v === value) ? value : options[0][0]); el.dataset.field = `tt-${name}`; return el; };
  const title = text('title', old.title), author = text('author', all.author), description = text('description', old.description), name = text('name', old.name ?? `tt_um_${plan.top}`, { spellcheck: 'false' });
  const tiles = choice('tiles', TILES.map(x => [x, x]), old.tiles), licence = choice('licence', LICENCES.map(l => [l.id, l.label]), all.licence);
  // (a reset to ask about has no pin at first, nor the one kept: chosen each time, #12265; the pin proposed for one whose level the design does not show says so)
  const label = (b, p) => (p === first.pins[b.name] && first.guessed.includes(b.name) ? `${PIN_LABEL[p]} (level not shown)` : PIN_LABEL[p] ?? p);
  const bits = bitsOf(plan), asked = new Set(first.ask.map(r => r.name)), pins = new Map(bits.map(b => [b.name, choice(`pin-${b.name}`, [...(asked.has(b.name) ? [['', 'Choose…']] : []), ...pinsFor(b.dir).map(p => [p, label(b, p)])],
    asked.has(b.name) ? '' : pinsFor(b.dir).includes(old.pins?.[b.name]) ? old.pins[b.name] : first.pins[b.name])]));
  const row = (label, input) => { const [l, i] = field(label, input); l.dataset.noI18n = ''; return [l, i]; };
  let made = null;
  const values = () => ({ title: title.value, author: author.value, description: description.value, name: name.value.trim(), tiles: tiles.value, licence: licence.value, pins: Object.fromEntries([...pins].map(([b, el]) => [b, el.value])) });
  const r = await dialog({
    title: 'Tiny Tapeout Project', width: 620, className: 'tt-project',
    body: h('div', {},
      h('div', { class: 'form-grid' }, ...field('Title:', title), ...field('Author:', author), ...field('Description:', description), ...field('Top module:', name), ...field('Tiles:', tiles), ...field('Licence:', licence)),
      h('fieldset', { class: 'tt-project-pins', style: { marginTop: '10px' } }, h('legend', {}, 'Pins'),
        h('div', { class: 'form-grid', style: { maxHeight: '220px', overflow: 'auto' } }, ...bits.flatMap(b => row(`${b.name}:`, pins.get(b.name))))),
      h('div', { class: 'hint', style: { marginTop: '10px' } }, PUBLIC_NOTE), err.el),
    buttons: [{ label: 'Export', primary: true, value: true, validate: () => { made = projectOf(plan, values()); return made.errors.length ? err.say(t(made.errors[0])) : true; } }, { label: 'Cancel', value: null }],
  });
  if (!r) return null;
  keep(design, values());
  return made;
}
