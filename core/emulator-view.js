// The Board Emulator's Watch and oscilloscope as a project keeps them (#6812): a module's watched signals and its scope's
// channels and settings, in the project's description (`emulator: { <module>: { watch: [name…], scope: { ch1, ch2, tdiv,
// vdiv, vdiv2, on1, on2, pos1, pos2, source, level, edge, mode } } }`), set in the emulator's side panel or by the MCP
// server's set_process_properties;
// each signal by its name from the top (`led`, `u_u1.q`, without the top's own name; a vector's bit `led(0)`, Verilog's
// `led[0]`). Isomorphic module.
import { SCOPE_PROPS, scopeSettingError, scopeValue } from './circuit-scope.js';
import * as V from './values.js';
import { byOldName } from './util.js';

/** A watched signal's value as the Watch shows it (`w` its width): a vector's bits and its hex, a bit's 0 / 1 / X; ? when
 *  unknown (#8051 phase 3d: the bench's Try it's and try_it's). */
export const watchText = (v, w) => (v == null || Array.isArray(v) ? '?' : w > 1 ? `${V.toBin(v)}${v.x ? '' : ` (${v.v.toString(16).toUpperCase()}h)`}` : v.x ? 'X' : v.v.toString());

const WATCH_MAX = 64, BITS_MAX = 64;

/** A signal's name from the top: its path without the top's name (`breadboard.u_u1.q` → `u_u1.q`). */
export function signalName(s, top) {
  const p = s.path || s.name;
  return top && p.startsWith(`${top}.`) ? p.slice(top.length + 1) : p;
}

/** The signals the Watch lists: the design's own (no memory, no string), each { s, name, full (its whole path) }. */
export function watchChoices(design) {
  const top = design.top?.name;
  return design.signals.filter((s) => !Array.isArray(s.init) && s.t?.kind !== 'str').map((s) => ({ s, name: signalName(s, top), full: s.path || s.name }));
}

/** A vector's element `i` as its bit in the value (a `downto` range's rightmost index its bit 0, a `to` range's leftmost
 *  its top bit). */
const bitOf = (t, i) => (t.desc ? i - t.right : t.right - i);

/**
 * The scope's channel choices: each one-bit signal, and each bit of a logic vector (at most 64 bits), as { s, bit, name,
 * full }: `led(0)` in VHDL, `led[0]` in Verilog.
 */
export function scopeChoices(design) {
  const out = [];
  for (const c of watchChoices(design)) {
    const t = c.s.t;
    if (t?.w === 1) out.push({ ...c, bit: 0 });
    else if (t?.kind === 'logic' && t.w > 1 && t.w <= BITS_MAX && Number.isInteger(t.left) && Number.isInteger(t.right)) {
      const [a, b] = /\.s?v$/i.test(c.s.file || '') ? ['[', ']'] : ['(', ')'];
      const step = t.desc ? -1 : 1;
      for (let i = t.left, k = 0; k < t.w; i += step, k++) out.push({ s: c.s, bit: bitOf(t, i), name: `${c.name}${a}${i}${b}`, full: `${c.full}${a}${i}${b}` });
    }
  }
  return out;
}

/** An FPGA's oscilloscope's settings before the project's (#5383: its box's, try_it's `scopes`), and its signals' level of
 *  a 1 (the board's I/O, V). */
export const EMU_SCOPE = { tdiv: 1e-6, vdiv: 1, level: 1.6 };
export const EMU_VOLTS = 3.3;

/** A module's saved Watch and scope, or {} (pj: the project's description). */
export const emulatorViewOf = (pj, module) => pj?.emulator?.[module] ?? {};

/** What is wrong with a view to save ({ watch, scope }), or null. */
export function emulatorViewError(view) {
  if (view == null || typeof view !== 'object' || Array.isArray(view)) return 'an object { watch, scope }';
  for (const k of Object.keys(view)) if (!['watch', 'scope'].includes(k)) return `${k}: not a setting of the emulator (watch, scope)`;
  const { watch, scope } = view;
  if (watch !== undefined) {
    if (!Array.isArray(watch) || watch.some((w) => typeof w !== 'string' || !w.trim())) return 'watch: a list of signal names (led, u_u1.q)';
    if (watch.length > WATCH_MAX) return `watch: at most ${WATCH_MAX} signals`;
  }
  if (scope !== undefined) {
    if (scope == null || typeof scope !== 'object' || Array.isArray(scope)) return `scope: an object { ch1, ch2, ${SCOPE_PROPS.join(', ')} }`;
    for (const [k, v] of Object.entries(scope)) {
      if (k === 'ch1' || k === 'ch2') { if (v !== null && (typeof v !== 'string' || !v.trim())) return `scope.${k}: a one-bit signal's name (led(0), tick), or null`; continue; }
      if (!SCOPE_PROPS.includes(k)) return `scope.${k}: not a setting of the oscilloscope (ch1, ch2, ${SCOPE_PROPS.join(', ')})`;
      const e = scopeSettingError(k, v);
      if (e) return `scope.${e}`;
    }
  }
  return null;
}

/** The project's description with a module's view changed: its watch and its scope's given keys replaced (a scope's
 *  null channel: none); a module's empty view dropped. */
export function withEmulatorView(pj, module, view) {
  const was = emulatorViewOf(pj, module);
  const next = { ...was, ...(view.watch !== undefined ? { watch: [...view.watch] } : {}),
    ...(view.scope !== undefined ? { scope: { ...was.scope, ...Object.fromEntries(Object.entries(view.scope).map(([k, v]) => [k, k === 'ch1' || k === 'ch2' ? v : scopeValue(k, v)])) } } : {}) };
  if (next.watch && !next.watch.length) delete next.watch;
  if (next.scope) { for (const k of ['ch1', 'ch2']) if (next.scope[k] == null) delete next.scope[k]; if (!Object.keys(next.scope).length) delete next.scope; }
  const all = { ...pj.emulator, [module]: next };
  if (!Object.keys(next).length) delete all[module];
  const { emulator, ...rest } = pj;   // eslint-disable-line no-unused-vars
  return Object.keys(all).length ? { ...rest, emulator: all } : rest;
}

/** A saved view against the design: { watch: [choices], ch: [choice|null, choice|null], missing: [names not in it] }
 *  (a VHDL block's signal by its name without the block's label too, as kept before #11325). */
export function resolveEmulatorView(view, design) {
  const w = watchChoices(design), sc = scopeChoices(design), missing = [];
  const find = (list, n) => list.find((c) => c.name === n) || byOldName(list, design.blocks, `${design.top?.name}.${n}`, (c) => c.full);
  const watch = (view.watch || []).map((n) => find(w, n) || (missing.push(n), null)).filter(Boolean);
  const ch = ['ch1', 'ch2'].map((k) => { const n = view.scope?.[k]; if (n == null) return null; return find(sc, n) || (missing.push(n), null); });
  return { watch, ch, missing };
}
