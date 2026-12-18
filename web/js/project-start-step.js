// Silinx - New Project's first page, Start with (#6906's phase 2, core/project-start.js; #7925 A3, #7892: no mode, profile
// nor kind): a Circuit (no device at start, #3780, #3891: no FPGA or HDL in its card, #5133), a Single device (one device:
// an FPGA's flow, its emulator and its programming; a processor board's) or Multi-device (several devices linked, roadmap
// #4695, #4702), each a card with a small drawing and a few words: what it is for, its data-start the start's id; nothing
// of it is kept, the project's bench saying what it is.
import { STARTS, startOn } from '/core/project-start.js';
import { SYSTEMS_OFF, systemsOn } from '/core/build-channel.js';
import { BOARD_TYPES } from '/core/processor-board.js';
import { h } from './ui.js';
import { sv } from './dom.js';

// each start's drawing, in the text's colour, its shapes as [tag, attributes]: a gate; a board, its chip and its header;
// two boards linked
const path = d => ['path', { d }];
const rect = (x, y, width, height, rx) => ['rect', { x, y, width, height, rx }];
const ART = {
  circuit: [path('M4 14h12M4 26h12M38 20h14'), path('M16 8h10a12 12 0 0 1 0 24H16z')],
  single: [rect(4, 6, 48, 28, 2), rect(20, 13, 14, 14), path('M17 16h3M17 20h3M17 24h3M34 16h3M34 20h3M34 24h3M44 12v16'),
    ['circle', { cx: 9, cy: 11, r: 1.5 }], ['circle', { cx: 9, cy: 29, r: 1.5 }]],
  multi: [rect(2, 10, 20, 20, 2), rect(8, 16, 8, 8), rect(34, 10, 20, 20, 2), rect(40, 16, 8, 8),
    ['path', { d: 'M22 17h12M22 23h12', 'stroke-dasharray': '3 2' }]],
};
const art = id => h('span', { class: 'kind-art', 'aria-hidden': 'true' },
  sv('svg', { viewBox: '0 0 56 40', width: 56, height: 40, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linejoin': 'round' },
    ...ART[id].map(([tag, a]) => sv(tag, a))));

/**
 * The page (`value`: the start first chosen, 'single' or 'circuit'). Returns { page, start(), circuit(), multi(),
 * boardType() }: the wizard's page, the start chosen now and the Single device card's Device Type (#5756: FPGA, Arduino,
 * PIC24, Raspberry Pi Pico, ESP32: the settings page's boards; FPGA for another card); `onChange(start)` is called when
 * either changes.
 */
export function startStep(value = 'single', onChange = () => {}) {
  let start = value;
  // (the Board card's Board Type, shown while it is chosen; the processors' where Systems are on, #5202)
  const typeSel = h('select', { class: 'board-type' }, ...(systemsOn() ? BOARD_TYPES : BOARD_TYPES.slice(0, 1)).map(x => h('option', { value: x.id, ...(x.id === 'fpga' ? {} : { 'data-no-i18n': true }) }, x.label)));
  const typeRow = h('div', { class: 'board-type-row' }, h('span', {}, 'Device Type:'), typeSel);
  // (a release: FPGA alone, no type to choose; else its place kept while another card is chosen: the window keeps its
  // size, #6143)
  const showType = () => {
    typeRow.style.display = systemsOn() ? '' : 'none';
    typeRow.style.visibility = start === 'single' ? '' : 'hidden';
  };
  typeSel.addEventListener('change', () => onChange(start));
  showType();
  const card = m => {
    // (Systems not in a release yet: its card disabled, the reason said, #5202)
    const off = !startOn(m.id);
    const input = h('input', { type: 'radio', name: 'project-start', value: m.id, disabled: off });
    input.checked = m.id === start;
    input.addEventListener('change', () => { if (input.checked) { start = m.id; showType(); onChange(start); } });
    return h('label', { class: `kind-card${off ? ' off' : ''}`, 'data-start': m.id },
      input, art(m.id),
      h('div', { class: 'kind-text' },
        h('div', { class: 'kind-name' }, m.label),
        h('div', { class: 'kind-about' }, m.about),
        off ? h('div', { class: 'kind-not-yet' }, SYSTEMS_OFF) : null,
        m.id === 'single' ? typeRow : null));
  };
  const page = {
    title: 'Start with',
    render: () => h('div', {},
      h('div', { class: 'hint' }, 'Choose what the project starts with.'),
      h('div', { class: 'kind-cards', role: 'radiogroup' }, ...STARTS.map(card))),
  };
  return { page, start: () => start, circuit: () => start === 'circuit', multi: () => start === 'multi', boardType: () => (start === 'single' ? typeSel.value : 'fpga') };
}
