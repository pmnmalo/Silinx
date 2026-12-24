// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// One Remove for a module (#7625, the maintainer's decisions on it): a Library module's use removed from its place only (a
// device's listing of it dropped, a chip of it on the bench deleted, a device's top unset), or, its Library row's Remove, the
// module removed everywhere: each of its uses on the bench removed so, its instances in other modules left (shown missing),
// every use named in a warning first ("bool is used 3 times: as xc3s250e's top, as F2's top, as U2 on the bench"). The
// Design pane's Remove (web/js/design-remove.js) and the MCP's remove_from_project (server/mcp-sources.js) do it so.
// Isomorphic module.
import { deleteItems } from './circuit-group.js';
import { setNodeProps } from './bench-node.js';
import { BENCH_PATH } from './bench-doc.js';

const lc = (s) => String(s ?? '').toLowerCase();
const eq = (a, b) => lc(a) === lc(b);
const CHIP = /^module:(.+)$/;
const VIEW = /\.(sch|asm|fsm|tt|bool|pn|circ|regs)\.json$/i;

/** A Library file's module: its drawing's name, else its HDL file's (lib/bool.fsm.json, lib/bool.vhd: bool). */
export const libraryModuleOf = (file) => String(file).split('/').pop().replace(VIEW, '').replace(/\.[^.]*$/, '');

/**
 * The uses of the module `module` on the bench `m` (a circuit's model): [{ kind: 'top' | 'listed' | 'chip', place: its
 * part's label (else its id), part: its id }]: a device's top (its part's module), a device's listing of it (its part's
 * Modules), a virtual chip of it. `single` ({ id, top }): a single device project's device, its top the project's (a top use
 * with no part: the caller's to unset). `mine`: which uses are of the module meant, others having its name
 * (core/module-names.js usesOf's, #9242; null: all).
 */
export function benchUses(m, module, { single = null, mine = null } = {}) {
  const out = [];
  for (const p of m?.parts ?? []) {
    const place = String(p.label || p.id);
    if (eq(CHIP.exec(String(p.type ?? ''))?.[1], module)) { out.push({ kind: 'chip', place, part: p.id }); continue; }
    if (p.module && eq(p.module, module)) out.push({ kind: 'top', place, part: p.id });
    if ((p.modules ?? []).some((x) => eq(x, module))) out.push({ kind: 'listed', place, part: p.id });
  }
  // (a single device with no folder of its own, a bench holding no device's: none, #7958)
  if (single?.id && single.top && eq(single.top, module) && !out.some((u) => u.kind === 'top' && eq(u.place, single.id))) out.unshift({ kind: 'top', place: single.id, part: null });
  return mine ? out.filter(mine) : out;
}

/**
 * A module's uses as its warning names them: `uses` moduleUses's for it (core/module-uses.js: { in, instance, top }: a
 * device's top, an instance in a module, a chip of a circuit, `in` its path) and the bench `m`'s listings of it (benchUses,
 * `opts` its): [{ kind: 'top' | 'listed' | 'chip' | 'instance', place, in }], each once.
 */
export function moduleRemovalUses(module, uses = [], m = null, opts = {}) {
  const out = uses.map((u) => (u.top ? { kind: 'top', place: u.in } : /\.circ\.json$/i.test(u.in) ? { kind: 'chip', place: u.instance, in: u.in } : { kind: 'instance', place: u.instance, in: u.in })).filter((u) => !opts.mine || opts.mine(u));
  const has = (k, place) => out.some((u) => u.kind === k && eq(u.place, place));
  for (const u of benchUses(m, module, opts)) if (!has(u.kind, u.place)) out.push({ kind: u.kind, place: u.place, ...(u.kind === 'chip' ? { in: BENCH_PATH } : {}) });
  return out;
}

/** A use's words in the warning: as xc3s250e's top, listed in F2, as U2 on the bench, as u1 in traffic. */
export function useWords(u) {
  if (u.kind === 'top') return `as ${u.place}'s top`;
  if (u.kind === 'listed') return `listed in ${u.place}`;
  if (u.kind === 'chip' && (!u.in || u.in === BENCH_PATH)) return `as ${u.place} on the bench`;
  return `as ${u.place} in ${u.in}`;
}

/** The warning of a module removed everywhere (`uses`: moduleRemovalUses's), or '' when it has none. */
export function usesWarning(module, uses = []) {
  if (!uses.length) return '';
  return `${module} is used ${uses.length} time${uses.length === 1 ? '' : 's'}: ${uses.map(useWords).join(', ')}.`;
}

/**
 * The bench `m` with the uses of `module` at `place` (a part's label: a device's id, a chip's label; null: everywhere)
 * removed: its chips deleted, its listings dropped, its tops unset. `single` as benchUses's. Returns { model (null: the
 * bench unchanged), removed: [the uses removed], projectTop: the single device's top unset (the project's: the caller's) }
 * or { error }: no use of it there.
 */
export function removeUses(m, module, place = null, { single = null, mine = null } = {}) {
  const removed = benchUses(m, module, { single, mine }).filter((u) => place == null || eq(u.place, place));
  if (place != null && !removed.length) return { error: `${module} is not used at ${place}: neither its top, nor listed there, nor a chip of it` };
  let model = m;
  const chips = removed.filter((u) => u.kind === 'chip').map((u) => u.part);
  if (chips.length) { const r = deleteItems(model, chips); if (r.error) return r; model = r.model; }
  for (const u of removed.filter((x) => x.kind !== 'chip' && x.part)) {
    const p = model.parts.find((x) => x.id === u.part);
    const r = setNodeProps(model, u.part, u.kind === 'top' ? { module: null } : { modules: (p.modules ?? []).filter((x) => !eq(x, module)) });
    if (r.error) return r;
    model = r.model;
  }
  return { model: model === m ? null : model, removed, projectTop: removed.some((u) => u.kind === 'top' && !u.part) };
}

/** The line a use's removal says (the console's, the MCP's). */
export function useRemovedLine(module, u) {
  if (u.kind === 'top') return `${module} is no longer ${u.place}'s top module: ${u.place} has none.`;
  if (u.kind === 'listed') return `${u.place} no longer lists ${module}.`;
  return `${u.place} (${module}) deleted from the bench.`;
}

/**
 * A missing module's references removed (#7940: a module the project refers to, its source gone): its uses at `place` (a
 * part's label; null: everywhere) on the bench `m`, as removeUses's (its chips deleted, its listings dropped, its tops
 * unset), nothing to delete on disk. { error } when it has none there (an instance of it in another module is that
 * module's code).
 */
export function removeMissing(m, module, place = null, opts = {}) {
  const r = removeUses(m, module, place, opts);
  if (!r.error && !r.removed.length) return { error: `${module} is not used on the bench: nothing to remove (an instance of it in another module is that module's code)` };
  return r;
}

/** The line a missing module's removal ends with (the console's, the MCP's). */
export const missingRemovedLine = (module) => `${module} removed from the project: its source is missing, no file to delete.`;

/** The uses a module leaving the project with its file `file` names in its warning (moduleRemovalUses's): a Library
 *  module's all of them; a bench module's (src/, #7942) none unless it has some on the bench (its chips go with it). */
export function leavingUses(file, uses = [], m = null, opts = {}) {
  const module = libraryModuleOf(file);
  if (!/^lib\//i.test(String(file)) && !benchUses(m, module, opts).length) return [];
  return moduleRemovalUses(module, uses, m, opts);
}
