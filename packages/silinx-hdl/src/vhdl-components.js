// The component a VHDL instance is of (#10893): its declaration, { name, generics, ports } (vhdl/parse-decls.js), in the
// instance's architecture, or in a package its module uses. A generic the instance does not map takes the component's default,
// not the entity's (IEEE 1076-1993, 5.2.2: the default binding maps each of the entity's generics to the component's).

const lc = s => String(s ?? '').toLowerCase();

/** The declaration the instance `it` of the module `mod` is of: { component, pkg: its package, null of the architecture's own };
 *  null of an instance of an entity (`entity work.t`) and when none is declared. packageNamed(name): a package, or none. */
export function componentOf(mod, it, packageNamed) {
  if (!it.ofComponent) return null;
  const name = lc(it.component ?? it.module), named = unit => unit?.components?.find(c => lc(c.name) === name);
  const own = named(mod);
  if (own) return { component: own, pkg: null };
  for (const u of mod?.uses || []) {
    const pkg = packageNamed(u), component = named(pkg);
    if (component) return { component, pkg };
  }
  return null;
}

/** The generics of an instance's component that it does not map: those with a default. */
export const unmappedDefaults = (component, it) => unmapped(component, it).filter(g => g.default);
/** All of them: one with no default is an error, whatever its entity gives (as in XST, HDLParsers:851). */
export function unmapped(component, it) {
  const mapped = new Set(it.params.map((p, k) => (p.value ? lc(p.name ?? component.generics[k]?.name) : null)));
  return component.generics.filter(g => !mapped.has(lc(g.name)));
}
