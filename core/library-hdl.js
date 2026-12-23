// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's Library drawings in its own language (#7837): a Library module (lib/) is shared by reference by every device
// that lists it (#7197, #7428), its row with no target language (#7189); a Library drawing's HDL file (its generatedFile,
// written in the project's language) is one for all of them, so a device whose language or VHDL standard is another
// (deviceLanguage: a VHDL-93 Basys2 that XST builds, a VHDL-2008 Nexys2, a Verilog board) has the drawing's HDL made in its
// own for its build, in memory: VHDL-93's and VHDL-2008's at the file's path, Verilog's at its .v (.sv), in place of the
// file. The project's lib/ is not touched. The server's Implement (server/bench-implement.js) and the browser edition's
// (web/js/api-local-device.js) do it the same way.
import { isView, drawingInLanguage } from './view-hdl.js';
import { loadCircuitHdl, needsCircuitHdl } from './circuit-hdl-lazy.js';   // (#9987)
import { inLibrary } from './bench-layout.js';
import { deviceLanguage, languageName } from './preferred-language.js';

/**
 * The Library files `listed` (listedFiles's) of the FPGA node `node` of the project `pj`, as it builds them: { files: the
 * paths its build holds, made: [{ path, text, replaces, drawing }] (an HDL made in its language, to be written at `path` in
 * place of the file `replaces`), lines: the console's (one per drawing made; a WARNING for one with errors, its file kept
 * as it is) }. `paths`: the project's files; `read(path)`: a file's text (async); `modules()`: the project's modules (a
 * schematic's symbols, async, read only for one).
 */
export async function deviceLibraryFiles(pj, node, listed, { paths, read, modules = async () => [] }) {
  const lang = deviceLanguage(node, pj), own = pj.sourceLanguage || {};
  // (the Library's drawings by their HDL file; one with a language of its own, Source Properties', kept in it)
  const drawings = new Map();
  for (const p of paths) {
    if (!inLibrary(p) || !isView(p) || own[p]) continue;
    let m;
    try { m = JSON.parse(await read(p)); } catch { continue; }
    if (m?.generatedFile) drawings.set(String(m.generatedFile).toLowerCase(), { path: p, text: JSON.stringify(m) });
  }
  const files = [], made = [], lines = [];
  for (const f of listed) {
    const d = drawings.get(f.toLowerCase());
    let r = null;
    if (d && needsCircuitHdl(d.path)) await loadCircuitHdl();
    try { r = d && drawingInLanguage(d.path, d.text, lang, { modules: /\.sch\.json$/i.test(d.path) ? await modules() : {} }); } catch { r = null; }
    if (!r) { files.push(f); continue; }
    if (r.errors.length || !r.hdl) { files.push(f); lines.push(`WARNING: ${node.id}: ${d.path} not made in ${languageName(lang)}, ${f} built as it is: ${r.errors.map(e => e.replace(`${d.path}: `, '')).join('; ')}`); continue; }
    const at = r.target || f;
    files.push(at);
    made.push({ path: at, text: r.hdl, replaces: f, drawing: d.path });
    lines.push(`${node.id}: ${r.module || d.path} (${d.path}) made in ${languageName(lang)}, its language: ${at}${at === f ? '' : ` in place of ${f}`}`);
  }
  return { files, made, lines };
}

/** The project `project` (nodeProject's) with the files `made` (deviceLibraryFiles's) in it: one made at another path
 *  (Verilog's .v) takes the place of the file it replaces, in that language. */
export function withLibraryFiles(project, made) {
  const by = new Map(made.filter(x => x.path !== x.replaces).map(x => [x.replaces, x.path]));
  if (!by.size) return project;
  return { ...project, files: project.files.map(f => (by.has(f.path) ? { ...f, path: by.get(f.path), lang: /\.s?v$/i.test(by.get(f.path)) ? 'verilog' : 'vhdl' } : f)) };
}
