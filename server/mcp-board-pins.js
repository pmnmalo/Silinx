// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// One board described for list_devices (its `board`, #5496): its clocks, its connectors and its pins, each with its level,
// whether it takes 5 V, and, a processor board's, what it can do. Read from the board's one description
// (core/board-description.js, core/board-functions.js), what is not known said so, never guessed.
import { boardDescription } from '../core/board-description.js';
import { boardFunctions } from '../core/board-functions.js';
import { nodeMcuBoard } from '../core/bench-doc.js';

// a function as said: PWM OC1A, UART0 TX, ADC; a pin its program gives any of the chip's buses: UART
const functionSaid = ({ kind, name, role }) => (kind === 'gpio' ? (role === 'in' ? 'GPIO (input only)' : 'GPIO')
  : [new RegExp(kind === 'uart' ? 'US?ART' : kind, 'i').test(name ?? '') ? null : kind.toUpperCase(), name, ['uart', 'spi', 'i2c'].includes(kind) && role !== 'io' ? role.toUpperCase() : null].filter(Boolean).join(' '));
const volts = (v) => (v == null ? 'level not known' : `${v} V`);
const hz = (f) => (f == null ? 'frequency not known' : f >= 1e6 ? `${f / 1e6} MHz` : `${f} Hz`);

/** The board `id` (`variant`: an FPGA board's; `mcu`: the chip in a processor board's socket) described: { text, data }, or null: no
 *  such board. data: { id, name, class, kind, clocks, connectors, pins: [{ id, label, std, volts, takes5V (true, false; null: not
 *  known), connectors: ['JA 1'], functions: [{ kind, name, role, run }] (a processor board's; null: not known) }], takes5VWhen,
 *  notRun (the chip's modules the bench does not run, by name), sources: { takes5V, functions } }. */
export function boardPins(id, { variant, mcu } = {}) {
  const d = boardDescription(id, { variant, mcu });
  if (!d) return null;
  const row = nodeMcuBoard({ board: id, mcu }), can = row ? boardFunctions(id, row) : null, at = new Map();
  for (const c of d.connectors) for (const p of c.pins) if (p.pin) at.set(p.pin, [...(at.get(p.pin) ?? []), p.no == null ? c.name : `${c.name} ${p.no}`]);
  const pins = [...d.pins.values()].map((p) => ({ id: p.id, label: p.label, std: p.std, volts: p.volts, takes5V: p.tolerant, connectors: at.get(p.id) ?? [], functions: can?.pins.get(p.id) ?? null }));
  const data = { id: d.id, name: d.name, class: d.class, kind: d.kind, clocks: d.clocks, connectors: d.connectors, pins,
    takes5VWhen: d.tolerance?.when ?? null, notRun: can?.notRun ?? [], sources: { takes5V: d.tolerance?.source ?? null, functions: can?.source ?? null } };
  const line = (p) => [`  ${p.id}${p.label ? ` (${p.label})` : ''}: ${volts(p.volts)}${p.std ? ` ${p.std}` : ''}`, p.takes5V ? 'takes 5 V' : p.takes5V === false ? 'takes no 5 V' : null,
    p.connectors.length ? `on ${p.connectors.join(', ')}` : null, p.functions?.length ? p.functions.map((f) => `${functionSaid(f)}${f.run ? '' : ' (not run on the bench)'}`).join(', ') : null].filter(Boolean).join('; ');
  const text = [`${d.name} (${d.id})`,
    ...d.clocks.map((c) => `Clock: ${c.name}${c.pin ? ` on ${c.pin}` : ''}, ${hz(c.hz)}`),
    ...(d.connectors.length ? [`Connectors: ${d.connectors.map((c) => `${c.name}${c.pmod ? ' (Pmod)' : ''}`).join(', ')}`] : []),
    'Pins:', ...pins.map(line),
    ...(data.takes5VWhen ? [`Takes 5 V: ${data.takes5VWhen} (${data.sources.takes5V}).`] : []),
    ...(pins.some((p) => p.takes5V === null && p.volts < 5) ? ['A pin below 5 V that says nothing of 5 V: not known, take it as one that does not.'] : []),
    ...(can?.notRun.length ? [`Its chip's, not run on the bench, their pins not said: ${can.notRun.join(', ')}.`] : [])];
  return { text: text.join('\n'), data };
}
