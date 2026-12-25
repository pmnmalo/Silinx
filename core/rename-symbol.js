// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Rename Symbol in a project (#178, #2558; out of web/js/refactor.js, for the MCP's rename_symbol): what a name at a place
// of a source is, the other files a new name goes to with it (a port's or a generic's: the instances of its module; a
// package's declaration: the files that use the package), why a new name is refused, and every file's edits. The names in
// one source: core/rename.js. The HDL editor's dialog (web/js/refactor.js) and server/mcp-rename-symbol.js's. Isomorphic.
import { renameSymbol, symbolAt, kindWord, interfaceUnit, renameInterfaceInSource, packageOf, packageDecl, renamePackageItemInSource } from './rename.js';

/**
 * The name at the 1-based `line` and `col` of `src` ({ path, lang, text }): { error }, or { src, line, col, sym, module (a
 * module, renamed in the whole project: core/rename-module.js), unit (the module whose port or generic it is), pkg (the
 * package it is declared in), others (the sources that instance the unit, or use the package), drawings (those whose
 * module is made of a drawing: not changed), count (its places in `src`) }. `sources`: the project's other HDL files,
 * `drawings`: the drawings' HDL ([{ path, lang, text }]); `isModule(name)`: whether the project has the module.
 */
export function symbolUses(src, line, col, { sources = [], drawings = [], isModule = () => false } = {}) {
  const at = symbolAt(src.text, src.lang, line, col);
  if (at.error) return { error: at.error };
  const { sym } = at, base = { src, line, col, sym, unit: null, pkg: null, decl: null, others: [], drawings: [] };
  if (sym.kind === 'module' || sym.kind === 'entity' || (sym.kind === 'component' && isModule(sym.name))) return { ...base, module: true, count: 0 };
  const unit = interfaceUnit(sym), pkg = unit ? null : packageOf(sym), decl = pkg ? packageDecl(src.text, src.lang, pkg.name) : null;
  const of = { ...base, module: false, unit, pkg, decl }, rest = sources.filter((s) => s.path !== src.path);
  const instances = (s) => renameInterfaceInSource(s.text, s.lang, unit.name, sym.name, `${sym.name}_`).count;
  return { ...of, others: unit ? rest.filter(instances) : decl ? rest.filter((s) => inOther(of, s, sym.name).count) : [],
    drawings: unit ? drawings.filter(instances) : [], count: renameSymbol(src.text, src.lang, line, col, sym.name).count };
}

// the source `s` of another file with the name changed: { text, count, edits } or { error }
function inOther(uses, s, name) {
  if (uses.unit) return renameInterfaceInSource(s.text, s.lang, uses.unit.name, uses.sym.name, name);
  return s.lang === uses.src.lang ? renamePackageItemInSource(s.text, s.lang, uses.decl, uses.sym.name, name) : { count: 0 };
}

/** The renaming of `uses` (symbolUses) to `name`: { error }, or { count (in its file), edits, text, files: [{ path, text, edits }] (the
 *  others') }. `text`: its source as it is now (an editor's); `others` false: its own file alone. */
export function renameUses(uses, name, { text = uses.src.text, others = true } = {}) {
  const r = renameSymbol(text, uses.src.lang, uses.line, uses.col, name);
  if (r.error) return { error: r.error };
  const files = [];
  for (const s of others ? uses.others : []) {
    const o = inOther(uses, s, name);
    if (o.error) return { error: `'${name}' is already used for another object in ${s.path}, where '${uses.sym.name}' is visible: choose another name.` };
    if (o.edits?.length) files.push({ path: s.path, text: o.text, edits: o.edits });
  }
  return { count: r.count, edits: r.edits, text: r.text, files };
}

const places = (n) => `${n} ${n === 1 ? 'place' : 'places'}`;
/** What was renamed, said ('Renamed 'a' to 'b' (3 places).'). */
export const renamedText = (sym, name, { count, files }) => (files.length
  ? `Renamed '${sym.name}' to '${name}': ${count} in this file, and in ${files.length} other ${files.length === 1 ? 'file' : 'files'}.`
  : `Renamed '${sym.name}' to '${name}' (${places(count)}).`);
/** The drawings whose module has the old name still, said ('' none). */
export const notChanged = (uses) => (uses.drawings.length
  ? `Not changed: the instances of '${uses.unit.name}' in ${uses.drawings.map((s) => s.path).join(', ')} (made from the drawing: change them there).` : '');
/** How many places of its file a renaming changes, said. */
export const renamesText = (uses) => `Renames the ${kindWord(uses.sym)} '${uses.sym.name}' everywhere it is used in this file: ${places(uses.count)}.`;
