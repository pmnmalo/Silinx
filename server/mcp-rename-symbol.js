// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's rename_symbol (#10605): Rename Symbol… (F2) of the HDL editor, by the same function
// (core/rename-symbol.js): a signal, a port, a constant, a type… of a VHDL or Verilog source renamed everywhere it means the
// same object, a port or a generic in the instances of its module in the other files too, a package's declaration in the
// files that use the package. A module is rename_module's; a drawing's generated HDL is not changed, its drawing is.
import * as P from './projects.js';
import { toolError, readProject, viewSourcesOf, STR, PROJECT } from './mcp-util.js';
import { versionBefore } from './versions.js';
import { renamedText, notChanged, renameUses, symbolUses } from '../core/rename-symbol.js';
import { declares } from '../core/project-entries.js';

const isHdl = (s) => s.lang === 'vhdl' || s.lang === 'verilog';

// the project's HDL: the files by hand, and the drawings' (each under its drawing's path), its file or made in memory
async function hdlOf(name, pj) {
  const sources = (await P.readSources(name)).filter((s) => !s.missing && isHdl(s)), of = new Map();
  for (const f of (await P.fileTree(name)).filter((p) => /\.json$/i.test(p))) {
    try { const g = JSON.parse(await P.readFile(name, f)).generatedFile; if (g) of.set(g, f); } catch { /* not a drawing */ }
  }
  const own = new Set(sources.map((s) => s.path)), made = (await viewSourcesOf(name, pj, true, [], { list: true })).filter((s) => isHdl(s) && /\.json$/i.test(s.path) && !own.has(s.path));
  return { sources: sources.filter((s) => !of.has(s.path)), drawings: [...sources.filter((s) => of.has(s.path)).map((s) => ({ ...s, path: of.get(s.path) })), ...made], of };
}

// the column (1-based) of `symbol` on the line `line` of a source: its first place there as a whole name
function columnOf(src, line, symbol) {
  const text = src.text.split('\n')[line - 1];
  if (text == null) throw toolError(`'${src.path}' has no line ${line}`);
  const t = src.lang === 'vhdl' ? text.toLowerCase() : text, s = src.lang === 'vhdl' ? symbol.toLowerCase() : symbol, word = /[\w$]/;
  for (let at = t.indexOf(s); at >= 0; at = t.indexOf(s, at + 1)) if (!word.test(t[at - 1] ?? ' ') && !word.test(t[at + s.length] ?? ' ')) return at + 1;
  throw toolError(`no '${symbol}' on ${src.path} line ${line}`);
}

export const RENAME_SYMBOL_TOOLS = [
  {
    name: 'rename_symbol', title: 'Rename Symbol',
    description: 'Rename a name of a VHDL or Verilog source (a signal, port, constant, generic, type, label…) everywhere it means the same object, as the editor\'s Rename Symbol… (F2): never a comment, a string or another object of that name; a port or generic in its module\'s instances in the other files too, a package\'s declaration in the files that use it (this_file: not). A name taken or reserved: refused, nothing written. A version of the project is kept first. A module: rename_module; a drawing\'s signal: rename_signal.',
    inputSchema: { type: 'object', properties: { project: PROJECT, file: STR('The VHDL or Verilog source.'), line: { type: 'integer', minimum: 1, description: 'A line the name is on (its declaration\'s, or a use).' },
      symbol: STR('The name now.'), to: STR('Its new name.'), this_file: { type: 'boolean', description: 'In this file alone (default: the other files with it).' } },
    required: ['project', 'file', 'line', 'symbol', 'to'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, file, line, symbol, to, this_file: alone = false }) {
      const pj = await readProject(name), { sources, drawings, of } = await hdlOf(name, pj);
      if (of.has(file)) throw toolError(`'${file}' is generated from its drawing: rename it in ${of.get(file)} (rename_signal)`);
      const src = sources.find((s) => s.path === file);
      if (!src) throw toolError(`'${file}' is no VHDL or Verilog source of '${name}'`);
      const uses = symbolUses(src, line, columnOf(src, line, symbol), { sources, drawings, isModule: (n) => [...sources, ...drawings].some((s) => declares(s.text, n)) });
      if (uses.error) throw toolError(uses.error);
      if (uses.module) throw toolError(`'${uses.sym.name}' is a module: rename_module renames it in the whole project`);
      const data = { project: name, file, kind: uses.sym.kind, from: uses.sym.name, to };
      if (to === uses.sym.name) return { text: `'${to}' is its name already.`, data: { ...data, count: 0, changed: [], not_changed: [] } };
      const r = renameUses(uses, to, { others: !alone });
      if (r.error) throw toolError(r.error);
      const v = await versionBefore(P, name, 'before-rename', { author: 'MCP' });
      const writes = [{ path: file, text: r.text }, ...r.files];
      try { for (const w of writes) await P.writeFile(name, w.path, w.text); } catch (e) { throw toolError(e.message); }
      return { text: [...(v?.error ? [`WARNING: rename_symbol: no version of '${name}' kept before it: ${v.error}.`] : []), renamedText(uses.sym, to, r), ...r.files.map((f) => `  ${f.path}: ${f.edits.length}`), notChanged(uses)].filter(Boolean).join('\n'),
        data: { ...data, count: r.count, changed: writes.map((w) => w.path), not_changed: uses.drawings.map((s) => s.path) } };
    },
  },
];
