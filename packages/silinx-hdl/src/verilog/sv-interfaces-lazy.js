// Silinx - SystemVerilog's interfaces' flattening out of the start-up (#8034, #5093, as the primitives' libraries are, #7107):
// compile imports flattenInterfaces from here. It is loaded in the background from this module's evaluation, given by the
// primitives' libraries (unisim.js, which a compile's path loads: the server statically, the page lazily) and awaited by
// core/unisim-lazy.js's loadPrimitives. Sources with no interface need none of it; an interface compiled before it is
// loaded is an error at its line, never a crash. Isomorphic.

// (held by the page, not by this module: a bundle may hold two copies of it, as core/unisim-lazy.js says)
const KEY = Symbol.for('silinx.svInterfaces');

/** Load the interfaces' flattening (once): verilog/sv-interfaces.js's module. */
export async function loadInterfaces() {
  return (globalThis[KEY] ??= await import('./sv-interfaces.js'));
}

/** Given by the module that holds it statically (verilog/sv-interfaces.js's module): the primitives' libraries, unisim.js. */
export function provideInterfaces(mod) { globalThis[KEY] ??= mod; }

// (and loaded in the background from the start, off the start-up's path: a compile that awaits nothing has it by then)
// (once the modules being evaluated are: it imports some of theirs, and Firefox refuses a module of a graph in evaluation,
// the flow's worker then not started, #11935)
if (!globalThis[KEY]) setTimeout(() => { if (!globalThis[KEY]) loadInterfaces().catch(() => {}); });

/** SystemVerilog's classes (#8804: ../sv-class.js, re-exported by sv-interfaces.js and loaded with it); before, an Err. */
export function svClasses(Err = Error, loc) {
  const mod = globalThis[KEY];
  if (!mod) throw new Err('SystemVerilog\'s classes are not loaded yet: check the design again', loc);
  return mod.classes;
}

/** The parser's covergroups' methods (#9104: parser-cover.js, re-exported by sv-interfaces.js and loaded with it); before,
 *  null. */
export const svCoverParser = () => globalThis[KEY]?.coverMethods ?? null;

/** Is it loaded? */
export const interfacesLoaded = () => !!globalThis[KEY];

// an interface's declaration at the start of a line (not a word of a comment)
const DECLARED = /^[ \t]*interface\s+\w/m;

/** verilog/sv-interfaces.js's flattenInterfaces once loaded; before, the sources as they are, and an error at each
 *  interface's declaration. */
export function flattenInterfaces(sources) {
  const mod = globalThis[KEY];
  if (mod) return mod.flattenInterfaces(sources);
  const errors = [], names = new Set();
  for (const s of sources) {
    if (s.lang !== 'verilog' || !DECLARED.test(s.text)) continue;
    const line = s.text.slice(0, s.text.search(DECLARED)).split('\n').length;
    errors.push({ file: s.path, line, col: 1, severity: 'error', message: 'SystemVerilog\'s interfaces are not loaded yet: check the design again' });
    for (const m of s.text.matchAll(/^[ \t]*interface\s+(\w+)/gm)) names.add(m[1]);   // (their ports' modules not said again)
  }
  return { sources, errors, uses: new Map(), names };
}
