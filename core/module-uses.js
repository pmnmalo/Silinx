// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's modules and where they are used, and its instances under its bench (#7198, the project model #7189's phase 10:
// the Design pane's Modules and Hierarchy, the MCP's project_info): each module once with its uses (an instance in another
// module's HDL; a chip on the bench or in a circuit), an unused one none (a library); the hierarchy the bench's devices,
// each its top's instances to any depth (a module that comes back to itself a leaf there), and the bench's chips.
// Isomorphic module.
import { instancesOf, instanceOrder, naturalCompare, placeOf } from './hier-order.js';
import { findModule, usedArchitectures } from './elaborate.js';
import { deviceKind } from './source-types.js';
import { VIEW_RE } from './drawing-kinds.js';

const lc = (s) => String(s ?? '').toLowerCase();
const CHIP = /^module:(.+)$/;

/**
 * The modules of `lib` (`modules`: their names, the project's own; all of lib's but packages when none) with their uses:
 * [{ name, file, uses: [{ in, instance }] }] by name, `in` the module that holds the instance, or the path of the circuit
 * (`circuits`: { path: model }) whose chip it is (a circuit whose module is in `lib` counted by its HDL's instances).
 * `used` (usedModules's): only the instances in those modules counted, a chip on a circuit always (#7396). `tops`
 * ([{ node, module }]: each device and its top, deviceTops's): a module that is a device's top used there too, one use per
 * device ({ in: the device, top: true }; #7531, the maintainer's decision: bool the top of two devices and a chip of the
 * bench, ×3).
 */
export function moduleUses(lib, { modules = null, circuits = {}, used = null, tops = [] } = {}) {
  const mods = [...lib.modules.values()].filter((m) => m.kind !== 'package' && (!modules || modules.some((n) => lc(n) === lc(m.name))));
  const out = new Map(mods.map((m) => [lc(m.name), { name: m.name, file: m.file, uses: [] }]));
  for (const m of usedArchitectures([...lib.modules.values()], n => findModule(lib, n))) {
    // (`used`, usedModules's: only the instances in a module a top uses, #7396)
    if (m.kind === 'package' || (used && !used.has(lc(m.name)))) continue;
    for (const i of instancesOf(m)) out.get(lc(i.module))?.uses.push({ in: m.name, instance: i.name });
  }
  const seen = new Set();
  for (const t of tops) {
    if (!t?.node || !t.module || seen.has(lc(t.node))) continue;
    seen.add(lc(t.node));
    out.get(lc(t.module))?.uses.push({ in: t.node, instance: null, top: true });
  }
  for (const [path, c] of Object.entries(circuits)) {
    // (a circuit whose module's instances are counted above: not again; the bench's own, compiled in the interface and no
    // device's top, its chips counted here, #7531)
    if (lib.modules.has(lc(c?.name)) && (!used || used.has(lc(c.name)))) continue;
    for (const p of c?.parts ?? []) { const k = CHIP.exec(p.type)?.[1]; if (k) out.get(lc(k))?.uses.push({ in: path, instance: p.label || p.id }); }
  }
  return [...out.values()].sort((a, b) => naturalCompare(a.name, b.name));
}

/** The instances under the module `top` of `lib`, to any depth: [{ instance, module, children }], each module's in the Design
 *  pane's order; a module that holds itself (through others) a leaf where it comes back; none for a module not in `lib`. */
export function instanceTree(lib, top, above = [], arch = null) {
  const m = lib.modules.get(lc(top));
  const at = placeOf(top, arch);
  if (!m || above.includes(at)) return [];
  return instanceOrder(instancesOf(m, arch)).map((i) => ({ instance: i.name, module: i.module, children: instanceTree(lib, i.module, [...above, at], i.arch) }));
}

/** A use as its tip names it: an instance `u_lamps in top`, a device's top `top of F2` (#7531). */
export const useText = (x) => (x.top ? `top of ${x.in}` : `${x.instance} in ${x.in}`);

/** A module's uses as the Modules view says them: `traffic ×4`, its count, its places (useText's). */
export const usesLine = (u) => `${u.name} ×${u.uses.length}${u.uses.length ? ` (${u.uses.map(useText).join(', ')})` : ''}`;

/** The project's devices and their tops (moduleUses's `tops`, #7531): `nodes` ([{ id, module }]: its nodes, a System's or a
 *  single device's), a single device's top `own` (its silinx.json's) when its node names none. A bench holding no device's
 *  own node (kind design, #7892) is no device: its top no device's (#7958). */
export const deviceTops = (nodes = [], own = null) => nodes.filter((n) => deviceKind(n) !== 'design')
  .map((n, _, ds) => ({ node: n.id, module: n.module || (ds.length === 1 ? own : null) })).filter((t) => t.node && t.module);

/**
 * The Design pane's tree `tree` (core/project-device-info.js benchTree's rows) with its instances (the Hierarchy view): under each
 * device's row its top's instances (`topOf(nodeId)`: its top module, or null), on each bench's row its chips
 * (`chipsOf(circuitPath)`: core/circuit-rows.js circuitChips's, its ICs and its virtual chips, #8223), and the Library
 * modules a device lists but its top does not instantiate (`listedOf(nodeId)`: their names, #7492: a microcontroller's
 * drawn module, its row where it is used); a circuit module's rows its chips (`circuitOf(module)`: circuitChips's of its
 * drawing, else null), not its HDL's instances (#8223); a copy, rows { kind: 'instance' | 'chip' | 'ic' | 'module' | 'listed', instance,
 * module (an IC's chip, SN74LS04, and its type), children }.
 */
export function withInstances(tree, lib, { topOf = () => null, chipsOf = () => [], listedOf = () => [], circuitOf = () => null } = {}) {
  const ic = (c) => ({ kind: 'ic', instance: c.instance, chip: c.chip, type: c.type, children: [] });
  // (the rows under the module `m`, instanceTree's: its instances to any depth, a module that comes back to itself a leaf;
  // a circuit's its chips)
  const under = (m, above = []) => {
    const mod = lib.modules.get(lc(m)), chips = circuitOf(m), up = [...above, lc(m)];
    if (above.includes(lc(m)) || (!mod && !chips)) return [];
    if (chips) return chips.map((c) => (c.kind === 'ic' ? ic(c) : { kind: 'instance', instance: c.instance, module: c.module, children: under(c.module, up) }));
    return instanceOrder(instancesOf(mod)).map((i) => ({ kind: 'instance', instance: i.name, module: i.module, children: under(i.module, up) }));
  };
  const has = (rows, m) => rows.some((r) => String(r.module).toLowerCase() === String(m).toLowerCase() || has(r.children, m));
  const walk = (row) => {
    const top = row.kind === 'node' ? topOf(row.node) : null;
    // (a Circuit project's bench, its modules no chip uses too, each its name alone with its instances, #8223: chipsOf's
    // { kind: 'module' } rows, core/circuit-rows.js benchChipRows's)
    const chips = row.kind === 'bench' ? chipsOf(row.circuit).map((c) => (c.kind === 'ic' ? ic(c) : c.kind === 'module' ? { kind: 'module', instance: null, module: c.module, children: under(c.module) }
      : { kind: 'chip', instance: c.instance, module: c.module, children: under(c.module) })) : [];
    const tops = top ? [{ kind: 'instance', instance: top, module: top, top: true, children: under(top) }] : [];
    const listed = row.kind === 'node' ? listedOf(row.node).filter((m) => !has(tops, m)).map((m) => ({ kind: 'listed', instance: null, module: m, children: [] })) : [];
    return { ...row, children: [...tops, ...listed, ...row.children.map(walk), ...chips] };
  };
  return walk(tree);
}

/** The modules the tops `tops` use (#7396): each top and every module under it, to any depth (lower case): a module that no
 *  top uses, and the instances in it, are no design's. */
export function usedModules(lib, tops = []) {
  const out = new Set();
  const walk = (tree) => { for (const i of tree) { out.add(lc(i.module)); walk(i.children); } };
  for (const t of tops.filter(Boolean)) { out.add(lc(t)); walk(instanceTree(lib, t)); }
  return out;
}

// a drawing's own module: its file's name (traffic.fsm.json: traffic)
const drawnModule = (path) => lc(String(path).split('/').pop().replace(VIEW_RE, ''));

/** Whether the module `m` ({ name, file }) is the project's own (#7397): its source one of `files` (the project's paths),
 *  and, in a drawing's generated HDL (`drawingOf(file)`: its drawing, or null), the drawing's own module: one more there, an
 *  adder made for a schematic's ADD8 (top_add), and a palette symbol's composition (ADD8 of ADD4) are Silinx's. */
export function ownModule(m, { files, drawingOf = () => null }) {
  if (!files.has(m.file)) return false;
  const d = drawingOf(m.file);
  return !d || drawnModule(d) === lc(m.name);
}
