// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's triggers as the project keeps them (#5497: silinx.json's system.simulate.triggers; what each is and how a run
// watches it: core/bench-trigger.js): checked, and cut to their fields. Apart from the run's part, whose decoders the page
// loads with a run, not at start-up (core/bench-alone.js reads the Simulation Properties there). Isomorphic, no DOM.

const TRIGGER_KINDS = ['edge', 'uart', 'spi', 'i2c'];
const EDGES = ['rising', 'falling', 'any'], DIRS = ['read', 'write'];
const FIELDS = { edge: ['edge'], uart: ['byte'], spi: ['mosi', 'miso'], i2c: ['addr', 'dir', 'byte'] };
const inTo = (v, max) => v == null || (Number.isInteger(v) && v >= 0 && v <= max);

/** A byte or an address as it is written (0x41, 65, 'A'), or NaN. */
export function readByte(text) {
  const t = String(text).trim(), c = /^'(.)'$/su.exec(t);
  if (c) return c[1].codePointAt(0);
  return /^(0x[0-9a-f]+|\d+)$/i.test(t) ? Number(t) : NaN;
}

/** Why `list` cannot be a bench's triggers, or null. */
export function triggersRefusal(list) {
  if (!Array.isArray(list)) return 'triggers: a list of { kind, on, … }';
  for (const [i, x] of list.entries()) {
    const at = `triggers[${i}]`;
    if (!TRIGGER_KINDS.includes(x?.kind)) return `${at}: its kind is one of ${TRIGGER_KINDS.join(', ')}`;
    if (typeof x.on !== 'string' || !x.on) return `${at}: on: the signal or the cable it watches`;
    const other = Object.keys(x).find(k => k !== 'kind' && k !== 'on' && !FIELDS[x.kind].includes(k));
    if (other) return `${at}: ${x.kind} has no '${other}' (${FIELDS[x.kind].join(', ')})`;
    if (x.kind === 'edge' && !EDGES.includes(x.edge)) return `${at}: edge: ${EDGES.join(', ')}`;
    if (x.dir != null && !DIRS.includes(x.dir)) return `${at}: dir: ${DIRS.join(', ')}`;
    for (const k of ['byte', 'mosi', 'miso']) if (!inTo(x[k], 255)) return `${at}: ${k}: a byte, 0 to 255`;
    if (!inTo(x.addr, 127)) return `${at}: addr: an I²C address, 0 to 127`;
  }
  return null;
}

/** A trigger as kept: its kind, its signal and the fields given. */
export const triggerOf = x => Object.fromEntries(['kind', 'on', ...FIELDS[x.kind]].filter(k => x[k] != null).map(k => [k, x[k]]));
