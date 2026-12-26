// The architectures of a VHDL entity (#10264): an entity may have several, and an instance names the one it takes,
// `entity work.t(rtl)`, or takes the last one analysed. The entity's module of the library is itself with its last
// architecture, as every reader has it; its others are kept beside it (`archs`), each a module like it, made when asked for.
//
//   addArchitecture(ent, a)       the parser's architecture `a` joined to its entity's module `ent`
//   architectureOf(mod, name)     the module with the architecture an instance names (none: the last); null: it has none so named
//   instanceModule(find, it)      { mod, unknown }: the module of the instance `it`, `unknown` when its architecture is none of its
//   usedArchitectures(modules, find)   each module with the architectures the design takes: its last, and those named
//   configurationErrors(...)      the configuration declarations that choose another architecture than the one taken
import { dedupe } from './vhdl/parse-helpers.js';
import { walkItems } from './util.js';

const lc = s => String(s ?? '').toLowerCase();

// what the architecture `a` gives its entity's module
function joined(ent, a) {
  const own = ent.entityPart;
  const out = { decls: [...own.decls, ...a.decls], items: a.items, uses: dedupe([...own.uses, ...(a.uses || [])]), arch: a.name };
  if (a.file !== ent.file) out.archFile = a.file;
  const slvArith = a.slvArith || own.slvArith;
  if (slvArith) out.slvArith = slvArith;
  if (a.arith || own.arith) out.arith = true;
  if (a.components) out.components = a.components;
  return out;
}
// (kept out of the module's own enumeration: what walks a module's whole tree meets its own architecture alone)
const keep = (mod, key, value) => Object.defineProperty(mod, key, { value, enumerable: false, configurable: true, writable: true });
const OPTIONAL = ['slvArith', 'arith', 'components', 'entityOnly', 'archFile'];

/** The architecture `a` (its name, file, decls, items, uses, components, slvArith, arith) joined to its entity's module `ent`, the
 *  last one its module's own; one of the same name analysed again takes the place of the earlier. */
export function addArchitecture(ent, a) {
  if (!ent.entityPart) keep(ent, 'entityPart', { decls: ent.decls || [], uses: ent.uses || [], ...(ent.slvArith ? { slvArith: ent.slvArith } : {}), ...(ent.arith ? { arith: true } : {}) });
  keep(ent, 'archs', [...(ent.archs || []).filter(x => x.name !== a.name), a]);
  for (const k of OPTIONAL) delete ent[k];
  Object.assign(ent, joined(ent, a));
}

const made = new WeakMap();   // an architecture not its entity's last -> its module (one each: elaboration compares them)

/** The module `mod` with its architecture `name`: `mod` itself for its last or for none named; null when it has none so
 *  named. (A Verilog module has no architectures; those of Silinx's primitives and of a simulation model that takes the design's
 *  place, `netlist`, are not named as the vendor's or the design's: any name is theirs.) */
export function architectureOf(mod, name) {
  if (!mod || !name || mod.lang !== 'vhdl' || mod.netlist || lc(name) === lc(mod.arch) || String(mod.file || '').startsWith('<silinx>/')) return mod;
  const a = (mod.archs || []).find(x => lc(x.name) === lc(name));
  if (!a) return null;
  if (!made.has(a)) {
    const m = { ...mod };
    for (const k of OPTIONAL) delete m[k];
    keep(m, 'archs', mod.archs);
    keep(m, 'entityPart', mod.entityPart);
    made.set(a, Object.assign(m, joined(mod, a)));
  }
  return made.get(a);
}

/** The module of the instance `it`, found by `find(name)`: { mod (null: none), unknown: it names an architecture its entity
 *  has not (mod: with its last one then) }. */
export function instanceModule(find, it) {
  const mod = find(it.module);
  const own = architectureOf(mod, it.arch);
  return { mod: own || mod, unknown: !!mod && !own };
}

/** The modules `modules`, each followed by itself with every other architecture an instance of them names (an architecture
 *  that nothing takes, and what it instantiates, left out). */
export function usedArchitectures(modules, find) {
  const out = [...modules], seen = new Set(out);
  for (let k = 0; k < out.length; k++) {
    walkItems(out[k].items, it => {
      if (it.kind !== 'instance' || !it.arch) return;
      const { mod } = instanceModule(find, it);
      if (mod && !seen.has(mod)) { seen.add(mod); out.push(mod); }
    });
  }
  return out;
}

/** What an entity without the architecture `name` has, for its message: ` (it has inv, buf)`. */
export const architecturesText = mod => (mod.archs?.length ? ` (it has ${mod.archs.map(a => a.name).join(', ')})` : '');

/** The errors of the configuration declarations `configurations` (the parser's: { name, entity, arch, bindings }) of `file`.
 *  None is applied: each that chooses what would be taken without it changes nothing and says nothing; one that chooses
 *  another architecture or entity, or one that is not there, is refused where it says so. */
export function configurationErrors(configurations, file, find) {
  const out = [];
  const say = (loc, message) => out.push({ file, line: loc.line, col: loc.col, severity: 'error', message });
  for (const c of configurations || []) {
    const refuse = (loc, entity, arch, how) => {
      const mod = find(entity);
      if (!mod || !arch || lc(arch) === lc(mod.arch) || mod.lang !== 'vhdl') return;
      if (!architectureOf(mod, arch)) say(loc, `entity '${mod.name}' has no architecture '${arch}'${architecturesText(mod)}`);
      else say(loc, `configuration '${c.name}' is not applied: '${mod.name}' has its architecture '${mod.arch}', the last one, not '${arch}'${how}`);
    };
    refuse(c.archLoc, c.entity, c.arch, '');
    for (const b of c.bindings) {
      if (b.unsupported) say(b.loc, `configuration '${c.name}' is not applied: ${b.unsupported}`);
      else if (lc(b.entity) !== lc(b.component)) say(b.loc, `configuration '${c.name}' is not applied: the component '${b.component}' is the entity of its name, not '${b.entity}'`);
      else refuse(b.loc, b.entity, b.arch, `: instantiate entity work.${b.entity}(${b.arch})`);
    }
  }
  return out;
}
