// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The order of the names wherever the hierarchy's names are listed (#3819): the Design pane's roots (the Implementation
// and the Simulation view) and a module's instances, the module pickers, the MCP's project_info. Natural order: the
// digit runs compared by their value (access_next_state_2 before access_next_state_10; leading zeros not counted), the
// rest case-insensitively; names equal so (x_1, X_01) keep their order (Array.sort is stable). One collator, the same
// in the browser and in Node.
import { architectureOf, implRoots, topCandidates } from './elaborate.js';
import { genChain } from './util.js';

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Compares two names in natural order (a comparator for Array.sort). */
export const naturalCompare = (a, b) => collator.compare(String(a ?? ''), String(b ?? ''));

/** The names sorted in natural order (a copy), the top (`top`, any case) first when it is among them. */
export function hierarchyOrder(names, top = '') {
  const isTop = n => !!top && String(n).toLowerCase() === String(top).toLowerCase();
  return [...names].sort((a, b) => (isTop(a) === isTop(b) ? naturalCompare(a, b) : isTop(a) ? -1 : 1));
}

/** The instances of the compiled module `mod` as the Design pane lists them (from the instances in its source, like ISE's
 *  Design view; moved from web/js/app.js, #7198, for the MCP too): [{ name (a generate loop's or branch's label its prefix,
 *  label.name), module, loc, arch (the architecture it names, if any) }], in their source's order. `arch`: the instances of
 *  that architecture of a VHDL module, the one its own instance names (#10264); none, or none of its: its last one's. */
export function instancesOf(mod, arch = null) {
  const out = [];
  const visit = (items, prefix) => {
    for (const it of items || []) {
      if (it.kind === 'instance') out.push({ name: prefix + it.name, module: it.module, loc: it.loc, ...(it.arch ? { arch: it.arch } : {}) });
      if (it.kind === 'generate_for') visit(it.items, `${prefix}${it.label}.`);
      if (it.kind === 'generate_if') {
        // (an else if chain in a loop, #3500)
        for (const g of genChain(it)) {
          visit(g.then, prefix + (g.label ? g.label + '.' : ''));
          if (!g.elseChain) visit(g.else, prefix);
        }
      }
    }
  };
  visit((architectureOf(mod, arch) || mod).items, '');
  return out;
}

/** The place of an instance in the modules above it: its module, and the architecture it names (lower case), so that an
 *  architecture that instantiates another of its own entity is not taken for a module that holds itself (#10264). */
export const placeOf = (module, arch) => `${module}${arch ? `(${arch})` : ''}`.toLowerCase();

/** A module's instances ({ name, module }) sorted by their names in natural order, then by their modules' (a copy). */
export function instanceOrder(instances) {
  return [...instances].sort((a, b) => naturalCompare(a.name, b.name) || naturalCompare(a.module, b.module));
}

/** The roots of a view's hierarchy in the Design pane's order: the Implementation view's (`sim` false) the top first,
 *  the Simulation view's (no top) in natural order; `visible` a module of the view (core/elaborate.js). */
export function hierarchyRoots(lib, { sim = false, top = '', visible = () => true } = {}) {
  return sim ? hierarchyOrder(topCandidates(lib).filter(visible)) : hierarchyOrder(implRoots(lib, { top, visible }), top);
}
