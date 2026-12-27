// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The devices of a bench's sub-circuits (#7716, after #7195's circuits placed as chips): a board, a device's own chip or an
// instrument inside a circuit the bench holds as a part (module:<its name>), at any depth, is a device of the bench's
// System as one on the bench itself. The bench flattened: its sub-circuits' devices among its parts, their cables among
// its cables. A sub-circuit of the Library (lib/) may be placed several times, each placement's devices named after it
// (U1's F1: U1_F1, its folder U1_F1/); one elsewhere once only, its devices keeping their names (a second placement
// left out, said). Read by core/bench-doc.js readBenchModel (the two import each other, neither at load time). Isomorphic module.
import { benchPartDef, isNodePart, linkEnd, BENCH_PATH } from './bench-doc.js';

const lc = (s) => String(s ?? '').toLowerCase();

/** Why the project's bench is no part (#7780): its root, never a module. */
export const BENCH_NOT_MODULE = "the project's bench is its root, not a module: no circuit nor schematic holds it";
/** The module of the project's bench (its circuit's name, lower case), from the project's texts ({ path: text or model }), or
 *  null when it has none (#7780). */
export function benchModule(texts = {}) {
  const t = texts?.[BENCH_PATH];
  if (t == null || t === '') return null;
  try { const m = typeof t === 'string' ? JSON.parse(t) : t; return m?.name ? String(m.name).toLowerCase() : null; } catch { return null; }
}
// whether a module's source is the bench (the interface reads a drawing's module from the drawing itself) or the HDL made
// from it at the project's root
const MODULE = /^module:/i;

// a circuit's model, from its text or as it is (null: unreadable)
const modelOf = (x) => { if (typeof x !== 'string') return x ?? null; try { return JSON.parse(x); } catch { return null; } };

/** The project's circuits by their module's name (lower case): { name: { path, model, lib } }; `circuits` { path: text or
 *  model } (its .circ.json files), one that cannot be read left out. */
export function circuitsByName(circuits = {}) {
  const out = {};
  for (const [path, x] of Object.entries(circuits)) {
    if (!/\.circ\.json$/i.test(path)) continue;
    const m = modelOf(x);
    if (!m?.name || !Array.isArray(m.parts)) continue;
    const k = lc(m.name);
    if (!out[k]) out[k] = { path, model: m, lib: /^lib\//.test(path) };
  }
  return out;
}

// whether a circuit holds a device, itself or through its sub-circuits, each looked into once (`holding`: the circuits it is
// inside, not looked into)
function holdsDevices(m, byName, defOf, holding = []) {
  const seen = new Set(holding);
  const look = (x) => {
    if (seen.has(lc(x.name))) return false;
    seen.add(lc(x.name));
    return (x.parts ?? []).some((p) => {
      if (isNodePart(defOf(p.type))) return true;
      const c = MODULE.test(String(p.type ?? '')) && byName[lc(String(p.type).slice(7))];
      return !!c && look(c.model);
    });
  };
  return look(m);
}

/** Which of the project's circuits as they are now (`circuits`: { path: text or model }) hold a device, themselves or through
 *  their sub-circuits at any depth (#7772): a function of a module's name, true or false, null when none of them is that
 *  module's. The circuits are read once, when it is first asked (#9695). */
export function deviceHolders(circuits = {}, { defOf = benchPartDef } = {}) {
  let byName = null;
  return (name) => {
    byName ??= circuitsByName(circuits ?? {});
    const c = byName[lc(name)];
    return c ? holdsDevices(c.model, byName, defOf) : null;
  };
}

/**
 * The bench `m` (a circuit) with its sub-circuits' devices (#7716): { model (the bench, its sub-circuits' device parts
 * and cables added: each part's id `<placement>_<id>`, its label its node's id, at its placement's place), within ({ node
 * id, lower case: its placement's path on the bench, U1 or U1/U2 }), ids ({ node id, lower case: its parts' ids down from the
 * bench's, U3/U1 }, #11362), warnings }. `circuits`: the project's circuits ({
 * path: text or model }); `defOf(type)`: a part's definition. The bench itself when no sub-circuit holds a device.
 */
export function flattenBench(m, circuits = {}, { defOf = benchPartDef } = {}) {
  const byName = circuitsByName(circuits), within = {}, ids = {}, warnings = [], once = {};
  const parts = [...(m?.parts ?? [])], cables = [...(m?.cables ?? [])];
  const taken = new Set(parts.filter((p) => isNodePart(defOf(p.type))).map((p) => lc(p.label || p.id)));
  // (a placement's devices, its sub-circuits' in turn: `path` its placement's on the bench, `pre` its devices' names'
  // prefix, `at` its place, `holding` the circuits it is inside)
  const walk = (c, idPath, path, pre, at, holding) => {
    const rename = (node) => (inner.has(lc(node)) ? `${pre}${node}` : node);
    const end = (e) => { const x = linkEnd(e); return x ? `${rename(x.node)}.${x.iface}` : e; };
    const inner = new Set((c.model.parts ?? []).filter((p) => isNodePart(defOf(p.type))).map((p) => lc(p.label || p.id)));
    for (const p of c.model.parts ?? []) {
      const d = defOf(p.type), x = (p.x ?? 0) + at.x, y = (p.y ?? 0) + at.y;
      if (isNodePart(d)) {
        const id = `${pre}${p.label || p.id}`;
        if (taken.has(lc(id))) { warnings.push(`${path}: a device named ${id} is on the bench already: ${path}'s left out`); continue; }
        taken.add(lc(id));
        within[lc(id)] = path;
        ids[lc(id)] = `${idPath}/${p.id}`;
        parts.push({ ...p, id: `${path.replace(/\//g, '_')}_${p.id}`, label: id, x, y, ...(p.links ? { links: p.links.map((l) => ({ id: `${pre}${l.id}`, a: end(l.a), b: end(l.b) })) } : {}) });
      } else place(p, `${idPath}/${p.id}`, `${path}/${p.label || p.id}`, pre, { x, y }, holding);
    }
    for (const k of c.model.cables ?? []) cables.push({ ...k, id: `${pre || `${path.replace(/\//g, '_')}_`}${k.id}`, a: end(k.a), b: end(k.b) });
  };
  // (a part that is a circuit holding devices: its placement)
  const place = (p, idPath, path, pre0, at, holding) => {
    if (!MODULE.test(String(p.type ?? ''))) return;
    const name = lc(String(p.type).slice(7)), c = byName[name];
    if (!c || holding.has(name) || !holdsDevices(c.model, byName, defOf, holding)) return;
    if (!c.lib && once[name]) { warnings.push(`${path}: ${c.model.name} holds devices and is placed already (${once[name]}): move it to the Library to place it again`); return; }
    if (!c.lib) once[name] = path;
    walk(c, idPath, path, c.lib ? `${pre0}${p.label || p.id}_` : pre0, at, new Set([...holding, name]));
  };
  for (const p of m?.parts ?? []) place(p, String(p.id), String(p.label || p.id), '', { x: p.x ?? 0, y: p.y ?? 0 }, new Set([lc(m.name)]));
  if (!Object.keys(within).length) return { model: m, within, warnings };
  return { model: { ...m, parts, ...(cables.length ? { cables } : {}) }, within, ids, warnings };
}

/**
 * Why a part of `type` cannot be placed in the circuit `m` at `path` (#7716), or null: a circuit holding devices
 * (module:<its name>) placed in a device's circuit (`inBench` false, core/mode-parts.js benchPlace); one out of the
 * Library placed in a Library circuit (each of its placements would place it again), or placed already in a circuit of
 * the project (its placements said: move it to the Library to place it again). `circuits`: the project's ({ path: text or
 * model }), `m` the one at `path` as it is now; `defOf(type)`: a part's definition.
 */
export function subCircuitRefusal(type, m, path, circuits = {}, { inBench = true, defOf = benchPartDef } = {}) {
  if (!MODULE.test(String(type ?? ''))) return null;
  const all = { ...circuits, ...(path ? { [path]: m } : {}) }, byName = circuitsByName(all), name = lc(String(type).slice(7)), c = byName[name];
  // (the bench itself: the project's root, never a module, #7780)
  if (name && name === benchModule(all)) return `${String(type).slice(7)}: ${BENCH_NOT_MODULE}`;
  if (!c || !holdsDevices(c.model, byName, defOf)) return null;
  const who = c.model.name;
  if (!inBench) return `${who}: it holds devices, which a device's circuit holds none of (${String(path).split('/').pop()})`;
  if (c.lib) return null;
  if (/^lib\//i.test(String(path ?? ''))) return `${who}: it holds devices and is not in the Library: a Library circuit places it once for each of its placements; move it to the Library first`;
  const at = Object.entries(all).flatMap(([f, x]) => (modelOf(x)?.parts ?? []).filter((p) => lc(p.type) === `module:${name}`).map((p) => `${p.label || p.id} in ${f}`));
  return at.length ? `${who}: it holds devices and is placed already (${at.join(', ')}): move it to the Library to place it again` : null;
}

