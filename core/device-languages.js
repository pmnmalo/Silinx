// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The language a device takes when it is added (#7192, the project model #7189's phase 4): the Silinx preferences hold a
// default per kind of device, an FPGA's (VHDL-93, VHDL-2008 or Verilog), a MicroPython board's (MicroPython or
// CircuitPython) and a C board's (C or C++); kept in the server's config.json (`languages`), read by the interface
// (Settings ▸ Device Languages) and the MCP's tools alike (set_device_languages), the browser edition in its own
// settings. A device placed on the bench (its part: an FPGA board, a device's own chip, a microcontroller board) takes
// its kind's default, stored then on its part (its `lang`, an FPGA's `vhdlStandard`, a Python board's `runtime`), so that
// the project opens the same on any computer; New Project's language is the FPGA's default too. Isomorphic.
import { partNodeKind, mcuBoard } from './system-doc.js';

/** The kinds of device and their languages: { id, name, choices: [[id, name]] }, the first choice the default. */
export const DEVICE_LANGUAGE_KINDS = Object.freeze([
  { id: 'fpga', name: 'FPGA', choices: [['vhdl-93', 'VHDL-93'], ['vhdl-2008', 'VHDL-2008'], ['verilog', 'Verilog']] },
  { id: 'python', name: 'MicroPython boards', choices: [['micropython', 'MicroPython'], ['circuitpython', 'CircuitPython']] },
  { id: 'c', name: 'C boards', choices: [['c', 'C'], ['cpp', 'C++']] },
]);
/** The defaults `raw` (config.json's `languages`, or the browser's) as they are kept: each kind's, its default for one
 *  missing or not its kind's. */
export function deviceLanguagesOf(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return Object.fromEntries(DEVICE_LANGUAGE_KINDS.map((k) => [k.id, k.choices.some(([id]) => id === r[k.id]) ? r[k.id] : k.choices[0][0]]));
}

/** Why `raw` (a change of the defaults) is refused, or null: a kind that is none, a language that is not its kind's. */
export function deviceLanguagesError(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'languages: { fpga, python, c }';
  for (const [k, v] of Object.entries(raw)) {
    const kind = DEVICE_LANGUAGE_KINDS.find((x) => x.id === k);
    if (!kind) return `languages: no kind of device '${k}' (${DEVICE_LANGUAGE_KINDS.map((x) => x.id).join(', ')})`;
    if (!kind.choices.some(([id]) => id === v)) return `languages.${k}: ${kind.choices.map(([id]) => id).join(', ')}, not '${v}'`;
  }
  return null;
}

// (which parts each kind is, #7219: the node kind a part makes, and for a microcontroller board the language its board
// takes, the first kind that matches; its part's fields from its default: asked of these, not of the kinds' names, #6051)
const KIND_PARTS = [{ id: 'fpga', node: 'fpga' }, { id: 'python', node: 'mcu', boardLang: 'micropython' }, { id: 'c', node: 'mcu' }];
const KIND_FIELDS = {
  fpga: (v) => (v === 'verilog' ? { lang: 'verilog' } : { lang: 'vhdl', ...(v === 'vhdl-2008' ? { vhdlStandard: '2008' } : {}) }),
  python: (v, d) => (v === 'circuitpython' && (mcuBoard(d.board)?.runtimes ?? []).includes('circuitpython') ? { runtime: 'circuitpython' } : {}),
  c: (v) => (v === 'cpp' ? { lang: 'cpp' } : {}),
};

/** The kind of device a part is (`d` its definition, core/circuit-parts.js partDef's): 'fpga', 'python', 'c', or null
 *  (no device: a Terminal, a broker, any other part). */
function deviceLanguageKind(p, d) {
  const node = partNodeKind(p, d), langs = mcuBoard(d.board)?.langs ?? [];
  return KIND_PARTS.find((k) => k.node === node && (!k.boardLang || langs.includes(k.boardLang)))?.id ?? null;
}

/** The fields a device's part takes when it is added (`defaults` deviceLanguagesOf's): an FPGA's language and standard, a
 *  Python board's firmware (CircuitPython where its board runs it), a C board's language; {} for a part that is no
 *  device, or a default its board does not take. */
export function partLanguage(defaults, p, d) {
  const kind = deviceLanguageKind(p, d);
  return kind ? KIND_FIELDS[kind](deviceLanguagesOf(defaults)[kind], d) : {};
}
