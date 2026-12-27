// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What is kept by a device's name follows the device (#11296): its build is in build/nodes/<its name>/, so a bench written
// with a device renamed moves it, one taken off its bench drops it, and one placed starts with none, whoever wrote the bench: the
// interface, the MCP server, an Undo, a version restored (core/project-write.js writeOver, both editions'). A device is told
// by its part's id, which a new name keeps. Isomorphic module.
import { benchPartDef, partNodeKind, PLAN_KINDS } from './bench-doc.js';
import { isName } from './ident.js';

// a bench's devices from its text: [{ id (its part's), type, name }], null when it cannot be read
function devicesOf(text) {
  let m;
  try { m = JSON.parse(String(text ?? '').replace(/^\uFEFF/, '')); } catch { return null; }
  if (!Array.isArray(m?.parts)) return null;
  return m.parts.filter((p) => p && PLAN_KINDS.includes(partNodeKind(p, benchPartDef(p.type))))
    .map((p) => ({ id: p.id, type: p.type, name: String(p.label || p.id) })).filter((d) => isName(d.name));
}

/** What the bench's text `now` does to the names of the devices of `was`: { renames: [{ from, to }], removed: [the names of
 *  those taken off], drop: [the names whose build is no device's now: theirs, and one left by a device of before under a
 *  name just taken], remade: [{ name, from, to }: a device's part made again with another id], when there is one }, or null: nothing (or no bench of before, or one that cannot be read). */
export function deviceMoves(was, now) {
  const a = devicesOf(was), b = a && devicesOf(now);
  if (!b) return null;
  // (a part made again with another id, Add Bench's: the same device, its name and its kind the same)
  const held = new Map(b.map((d) => [d, a.find((x) => x.id === d.id) ?? a.find((x) => x.name === d.name && x.type === d.type && !b.some((y) => y.id === x.id)) ?? null]));
  const renames = [...held].filter(([d, x]) => x && x.name !== d.name).map(([d, x]) => ({ from: x.name, to: d.name }));
  const kept = new Set(held.values()), moved = new Set(renames.map((r) => r.from));
  const removed = a.filter((x) => !kept.has(x)).map((x) => x.name), drop = [...removed, ...[...held].filter(([, x]) => !x).map(([d]) => d.name)];
  const remade = [...held].filter(([d, x]) => x && x.id !== d.id).map(([d, x]) => ({ name: d.name, from: x.id, to: d.id }));
  return renames.length || drop.length || remade.length ? { renames, removed, drop: [...new Set(drop)].filter((n) => !moved.has(n)), ...(remade.length ? { remade } : {}) } : null;
}

/** An object kept by the devices' names ({ name: value }) after `moves`: a renamed device's under its new name, a dropped
 *  one's gone, one left under a name now another device's gone too. */
export function movedByName(kept, { renames, drop }) {
  const to = new Map(renames.map((r) => [r.from, r.to])), taken = new Set([...drop, ...renames.map((r) => r.to)]);
  return Object.fromEntries([...Object.entries(kept).filter(([k]) => !to.has(k) && !taken.has(k)), ...Object.entries(kept).filter(([k]) => to.has(k)).map(([k, v]) => [to.get(k), v])]);
}

/** The serial numbers `kept` ({ name: core/device-identity.js storedBoard's }) with the new part of each device made again. */
export function remadeParts(kept, { remade = [] }) {
  return Object.fromEntries(Object.entries(kept).map(([k, v]) => { const r = remade.find((x) => x.name === k); return [k, r && v?.part === r.from ? { ...v, part: r.to } : v]; }));
}

/** Why the devices of `moves` are not renamed or removed now, or null: a process of the project `name` runs (`running`), its
 *  result would be of a device no longer so named. One only placed is not refused. */
export function busyProblem(name, { renames, removed }, running) {
  if (!running || !(renames.length || removed.length)) return null;
  const what = renames.length ? `'${renames[0].from}' is not renamed` : `'${removed[0]}' is not removed`;
  return `${what} while a process of '${name}' runs: stop it (or wait for it to finish) first`;
}
/** Why the build of the device `id` could not be moved (`why`), and what to do. */
export const notMoved = (id, why) => `the build of '${id}' (${deviceBuildDir(id)}) could not be moved (${why}): close what holds its files open, then try again`;

/** Where a device's build is, the project's path. */
export const deviceBuildDir = (name) => `build/nodes/${name}`;
/** Where a build is put aside while the names move (no device's name has a hyphen). */
export const movingDir = (name) => `build/nodes/${name}-moving`;
/** The files of a device's build (paths in it) that name the device's own files: the records of what it was built from. */
const BUILD_RECORDS = ['built-from.json', 'firmware/built-from.json', 'ps/built-from.json'];
const MEMORY = 'memory.txt';
/** A record of a build (its text) of a device renamed: its sources' paths and its files' in its folder of the new name. */
function movedRecord(text, { from, to, part = null }) {
  let r;
  try { r = JSON.parse(text); } catch { return text; }
  const at = (p) => (typeof p === 'string' && p.startsWith(`${from}/`) ? to + p.slice(from.length) : p);
  if (part && r?.part) r.part = part;
  if (r?.sources) r.sources = Object.fromEntries(Object.entries(r.sources).map(([f, h]) => [at(f), h]));
  if (r?.node) r.node = Object.fromEntries(Object.entries(r.node).map(([k, v]) => [k, at(v)]));
  return `${JSON.stringify(r, null, 2)}\n`;
}
/** The files of a device's build rewritten when it is renamed: its records, its memory report. */
export const REWRITTEN = [...BUILD_RECORDS, MEMORY];
/** The devices' parts made again (`remade`) as renames of none, for `rewritten`: their records' part the new one. */
export const remadeRecords = ({ remade = [] }) => remade.map((r) => ({ from: r.name, to: r.name, part: r.to }));
/** The text of its build's file `f` (a path in the build) after the rename `r` ({ from, to, part: its new part, when it has one }). */
export const rewritten = (f, text, r) => (BUILD_RECORDS.includes(f) ? movedRecord(text, r)
  : f === MEMORY ? String(text).replace(new RegExp(`^Memory of ${r.from} \\(`), `Memory of ${r.to} (`) : text);
/** Its files named after it (a Zynq's PS program): [the path before, after] in its build. */
export const namedInBuild = ({ from, to }) => [[`ps/out/${from}.elf`, `ps/out/${to}.elf`]];
