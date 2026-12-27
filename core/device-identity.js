// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Which device of the bench is which (#11362): a device's name may become another's (a pull, another branch, a merge, a bench
// edited outside Silinx), the id of its part does not. What is kept by a device's name outside the project's own files keeps
// its part beside it, its board's serial number on this computer and its build's record, and is that device's only while both
// agree; else its board is asked for again and it is not built. Isomorphic module.
import { benchPartDef, partNodeKind, PLAN_KINDS } from './bench-doc.js';
import { flattenBench } from './bench-flatten.js';
import { isName } from './ident.js';

const has = (o, k) => Object.hasOwn(o, k);

/** The part of each device of the bench's text `text`: { device's name: its part's id }, one inside a sub-circuit with its
 *  placements' (U3/U1); `circuits`: the project's circuits ({ path: text }). {} when it is no bench or cannot be read. */
export function deviceParts(text, circuits = {}) {
  let m;
  try { m = JSON.parse(String(text ?? '').replace(/^\uFEFF/, '')); } catch { return {}; }
  if (!Array.isArray(m?.parts)) return {};
  const f = flattenBench(m, circuits), out = {};
  for (const p of f.model.parts) {
    if (!p || !PLAN_KINDS.includes(partNodeKind(p, benchPartDef(p.type)))) continue;
    const name = String(p.label || p.id);
    if (isName(name)) Object.defineProperty(out, name, { value: f.ids?.[name.toLowerCase()] ?? String(p.id), enumerable: true });
  }
  return out;
}

const partOf = (v) => (v && typeof v === 'object' ? v.part ?? null : null);
const serialOf = (v) => (v && typeof v === 'object' ? v.serial ?? null : v);

/** A project's stored serial numbers as text by device ({ name: serial, or null: forgotten }), what is no serial left out. */
export const serialsOf = (own) => Object.fromEntries(Object.entries(own ?? {}).map(([k, v]) => [k, serialOf(v)]).filter(([, s]) => s === null || typeof s === 'string'));

/** What is stored for a device's board: its serial number (null: any board of its kind) and its part when it is known. */
export const storedBoard = (serial, part = null) => (part ? { serial, part } : serial);

/** The stored serial numbers `own` with the device `node`'s, of the part `part`. One kept there for another part stays, under no
 *  device's name, until that part's device has its own: its board is still asked for, never the one left over. */
export function withBoard(own, node, serial, part = null) {
  const was = Object.hasOwn(own ?? {}, node) ? own[node] : null, other = partOf(was);
  const kept = Object.entries(own ?? {}).filter(([k]) => k !== node && k !== `(${part})`);
  if (part && other && other !== part && !kept.some(([, v]) => partOf(v) === other)) kept.push([`(${other})`, was]);
  return Object.fromEntries([...kept, [node, storedBoard(serial == null ? null : String(serial).trim(), part)]]);
}

/**
 * The stored serial numbers `own` ({ name: storedBoard }) for the bench's devices `parts` (deviceParts's): { serials: { name:
 * serial or null }, ask: [the devices whose board is asked for again] }. One stored with its part is the device's of that name and
 * part; a device with one under another name, or whose name has another part's, is asked for. One stored with no part (before
 * #11362) is its name's, as it was, unless one of them names no device now: the names changed, and nothing says which is which.
 */
export function boardsFor(own, parts) {
  const names = Object.keys(parts ?? {}), kept = Object.entries(own ?? {}), serials = {}, ask = [];
  if (!names.length) return { serials: serialsOf(own), ask };
  const lost = kept.some(([k, v]) => !partOf(v) && !has(parts, k));
  for (const n of names) {
    const mine = kept.find(([k]) => k === n)?.[1], part = partOf(mine);
    if (mine === undefined ? lost || kept.some(([, v]) => partOf(v) === parts[n]) : part ? part !== parts[n] : lost) ask.push(n);
    else if (mine !== undefined) serials[n] = serialOf(mine);
  }
  return { serials: serialsOf(serials), ask };
}

/** The stored serial numbers with the part of each one kept before #11362, its device's now (before a git command writes the
 *  bench); as they are when one of them names no device: nothing says whose it is. */
export function withBoardParts(own, parts) {
  const kept = Object.entries(own ?? {});
  if (kept.some(([k, v]) => !partOf(v) && !has(parts, k))) return own;
  return Object.fromEntries(kept.map(([k, v]) => [k, partOf(v) ? v : storedBoard(serialOf(v), parts[k])]));
}

/** A build's record (its text) with its device's `part`, when it says none; null: nothing to write. */
export function recordWithPart(text, part) {
  let r;
  try { r = JSON.parse(text); } catch { return null; }
  if (!part || !r?.sources || r.part) return null;
  return `${JSON.stringify({ ...r, part }, null, 2)}\n`;
}

/** Whether a circuit written (its text `was`, now `text`) names what may be a device or hold some in another way (#11363): its
 *  parts of a device's kind and its sub-circuits, by id and name. False when either cannot be read. */
export function namesChanged(was, text) {
  const names = (t) => {
    let m;
    try { m = JSON.parse(String(t).replace(/^\uFEFF/, '')); } catch { return null; }
    if (!Array.isArray(m?.parts)) return null;
    return JSON.stringify(m.parts.filter((p) => p && (/^module:/.test(p.type) || PLAN_KINDS.includes(partNodeKind(p, benchPartDef(p.type))))).map((p) => [String(p.id), p.label ?? null]).sort());
  };
  const a = names(was);
  return a !== null && ![null, a].includes(names(text));
}

/** Why the build of the record `record` is not that of the device whose part is `part`, or null: it is, or nothing says. */
export const otherDevice = (record, part) => (record?.part && part && record.part !== part ? 'its last build is of another device, which had its name' : null);
/** A Zynq's PS build (its file `at`) refused: the last one is another device's, that had the name `id`. */
export const otherPsBuild = (at, id) => `${at} is another device's, which had the name ${id}: compile the PS program again (Compile PS Program)`;
