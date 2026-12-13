// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A circuit's rows in the Design pane's hierarchy (#8223, the maintainer's: every IC of a circuit an instance, as the other
// instances are): its ICs, each `U1 : SN74LS04` (the library's 74 and 4000 series, its other ICs, a project's KiCad IC),
// and its virtual chips (a project's module placed as a chip, `U5 : sch`), in the natural order of their instances; the
// bench's, then the modules of its place (src/) that no chip of it uses, each its name alone. The Design pane's rows
// (web/js/design-ics.js) and the MCP's project_info's `instances` (core/module-uses.js withInstances). Isomorphic module.
import { partDefOf } from './circuit-parts.js';
import { naturalCompare } from './hier-order.js';

const lc = (s) => String(s ?? '').toLowerCase();
const CHIP = /^module:(.+)$/;

/**
 * The chips of the circuit `m` (its model: { parts }): [{ kind: 'ic', instance, id, chip, type, title } | { kind: 'chip',
 * instance, id, module }], an IC's `chip` its part's name (SN74LS04, CD4011B), a virtual chip's `module` its module's; each
 * `instance` its part's label, else its id (`id`); in the natural order of the instances (U2 before U10). Its other parts (the
 * supply, switches, LEDs, displays, boards) none.
 */
export function circuitChips(m) {
  const out = [];
  for (const p of m?.parts ?? []) {
    const instance = String(p.label || p.id), mod = CHIP.exec(String(p.type ?? ''))?.[1];
    if (mod) { out.push({ kind: 'chip', instance, module: mod, id: String(p.id) }); continue; }
    let d = null;
    try { d = partDefOf(p); } catch { d = null; }
    if (d?.kind === 'ic') out.push({ kind: 'ic', instance, chip: String(d.chip || d.title || p.type), type: String(p.type), title: String(d.title || ''), id: String(p.id) });
  }
  return out.sort((a, b) => naturalCompare(a.instance, b.instance) || naturalCompare(a.chip ?? a.module, b.chip ?? b.module));
}

/** The bench's rows: its chips (circuitChips of its model `m`), then the modules `own` (its place's, in their order) that
 *  no chip of it uses, each { kind: 'module', module }. */
export function benchChipRows(m, own = []) {
  const chips = circuitChips(m);
  const used = new Set(chips.filter((c) => c.kind === 'chip').map((c) => lc(c.module)));
  return [...chips, ...own.filter((r) => !used.has(lc(r))).map((r) => ({ kind: 'module', module: String(r) }))];
}

/** The module a circuit drawing's file `path` makes: its file's name (sync.circ.json: sync). */
export const circuitModuleName = (path) => String(path).split('/').pop().replace(/\.circ\.json$/i, '');
