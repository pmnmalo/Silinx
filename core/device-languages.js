// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The language a device takes when it is added (#7192, the project model #7189's phase 4): the Silinx preferences hold a
// default per kind of device, an FPGA's (VHDL-93, VHDL-2008, Verilog or SystemVerilog, #8034), a MicroPython board's (MicroPython or
// CircuitPython) and a C board's (C or C++); kept in the server's config.json (`languages`), read by the interface
// (Settings ▸ Device Languages) and the MCP's tools alike (set_device_languages), the browser edition in its own
// settings. A device placed on the bench (its part: an FPGA board, a device's own chip, a microcontroller board) takes
// its kind's default, stored then on its part (its `lang`, an FPGA's `vhdlStandard` or `verilogStandard`, a Python board's `runtime`, a Pico's C, #9231), so that
// the project opens the same on any computer; New Project's language is the FPGA's default too. Isomorphic.
import { partNodeKind, mcuBoard, nodeArch } from './bench-doc.js';
import { runsPython } from './device-classes.js';
import { LANGUAGES, languageFields } from './preferred-language.js';

/** The kinds of device and their languages: { id, name, choices: [[id, name]] }, the first choice the default. */
export const DEVICE_LANGUAGE_KINDS = Object.freeze([
  { id: 'fpga', name: 'FPGA', choices: LANGUAGES },
  // (C too, #9231, the maintainer's: a board that takes C as well, the Raspberry Pi Pico, its C; MicroPython elsewhere)
  { id: 'python', name: 'MicroPython boards', choices: [['micropython', 'MicroPython'], ['circuitpython', 'CircuitPython'], ['c', 'C']] },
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

/** The kind of device a part is (`d` its definition, core/circuit-parts.js partDef's): 'fpga', 'python', 'c', or null
 *  (no device: a Terminal, a broker, any other part). */
// (by node kind, #6051: a table, not conditions on a kind's name) a node's kind of device: an FPGA's, a microcontroller's by
// its board's languages
const KIND_OF_NODE = { fpga: () => 'fpga', mcu: (d) => (runsPython(nodeArch(d)) ? 'python' : 'c') };
function deviceLanguageKind(p, d) {
  return KIND_OF_NODE[partNodeKind(p, d)]?.(d) ?? null;
}

// each kind of device's fields for its language `v` (`d` its part's definition)
const FIELDS_OF = {
  fpga: (v) => languageFields(v),
  python: (v, d) => (v === 'circuitpython' && (mcuBoard(d.board)?.runtimes ?? []).includes('circuitpython') ? { runtime: 'circuitpython' }
    : v === 'c' && (mcuBoard(d.board)?.langs ?? []).includes('c') ? { lang: 'c' } : {}),
  c: (v) => (v === 'cpp' ? { lang: 'cpp' } : {}),
};

/** The fields a device's part takes when it is added (`defaults` deviceLanguagesOf's): an FPGA's language and standard, a
 *  Python board's firmware (CircuitPython where its board runs it) or C (where it takes C, #9231), a C board's language; {} for a part that is no
 *  device, or a default its board does not take. */
export function partLanguage(defaults, p, d) {
  const kind = deviceLanguageKind(p, d);
  return kind ? FIELDS_OF[kind](deviceLanguagesOf(defaults)[kind], d) : {};
}
