// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Convert to Schematic of a circuit in its project (#3901): the schematic made (core/circuit-to-sch.js) and written, with
// its ICs' modules' HDL files, all or none, the interface's (web/js/circuit-convert.js) and the MCP's convert_drawing the
// same. It lands beside the circuit, a module of its own, <circuit>_sch, not linked to it: on the bench (src/) for a circuit
// of the bench and the bench's own, in the Library for a Library circuit. The circuit stays as it is. Isomorphic module.
import { circuitToSchematic } from './circuit-to-sch.js';
import { useProjectParts } from './circuit-kicad.js';
import { adoptDrawing, paletteModules } from './drawing-sync.js';
import { compile } from './compile.js';
import { BENCH_PATH, FOLDER_BENCH_PATH } from './bench-doc.js';
import { allOrNothing } from './take-back.js';
import { hdlLanguageOf, withProjectStandard } from './preferred-language.js';
import { giveLoneFolder } from './bench-hdl.js';

/** The folder of the schematic of the circuit at `path`: its own, the bench's modules' for the bench's own document. */
const schematicDir = (path) => (path === BENCH_PATH || path === FOLDER_BENCH_PATH || !path.includes('/') ? 'src' : path.replace(/\/[^/]*$/, ''));

/**
 * The circuit at `path` of the project `name` of the store `P` made a schematic, written: { path, module, hdl: [the files
 * of its ICs' modules written], drawn, modules, lines: [message], warnings: [message] }, or { errors: [message] },
 * nothing written. `layout`: elkjs's.
 */
export async function convertCircuit(P, name, path, { layout } = {}) {
  let model;
  try { model = JSON.parse(await P.readFile(name, path)); } catch (e) { return { errors: [`cannot read ${path}: ${e.message}`] }; }
  await useProjectParts(P, name);   // (its KiCad parts and its modules' chips)
  const pj = await P.readProject(name), files = await P.fileTree(name), dir = schematicDir(path);
  const modules = await paletteModules(P, name), hdl = (await P.readSources(name)).filter((s) => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'));
  // (every module's name, a Library circuit's ICs' too)
  const taken = new Set(Object.keys(modules).map((n) => n.toLowerCase()));
  try { for (const m of compile(hdl).modules.values()) taken.add(m.name.toLowerCase()); } catch { /* not compiled: the files' names below */ }
  const base = `${model.name || path.split('/').pop().replace(/\.circ\.json$/i, '')}_sch`;
  let module = base;
  for (let k = 2; taken.has(module.toLowerCase()) || files.includes(`${dir}/${module}.sch.json`); k++) module = `${base}${k}`;
  const text = Object.fromEntries(hdl.map((s) => [s.path, s.text]));
  // (an HDL file out of the project is not read: its name is not free)
  const textOf = (f) => text[f] ?? (files.includes(f) ? '' : null);
  // (in the project's language for new HDL, whatever the circuit's file says)
  const r = await circuitToSchematic({ ...model, lang: hdlLanguageOf(pj) }, { name: module, dir, modules, taken: new Set([...taken, module.toLowerCase()]), textOf, layout, path });
  if (r.errors) return { errors: r.errors };
  const target = `${dir}/${module}.sch.json`, made = r.modules.filter((x) => x.made);
  let folder = null, own = null;
  await allOrNothing(P, name, async (p) => {
    // (a single FPGA's folder made first, as Add Source on the bench makes it: the root's src/ is then the bench's, #8939)
    if (dir === 'src') folder = await giveLoneFolder(p, name);
    for (const x of made) await p.writeFile(name, x.path, x.text);
    await p.writeFile(name, target, JSON.stringify(withProjectStandard(pj, r.doc), null, 1));
    // (a Library schematic's HDL file, generated from it; a bench's has none, #8219)
    own = await adoptDrawing(p, name, target);
  });
  const said = own?.messages ?? [], { drawn, modules: placed } = r.counts, s = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  return { path: target, module, hdl: [...(own?.written ? [own.written] : []), ...made.map((x) => x.path)], drawn, modules: placed, warnings: [...r.warnings, ...said.filter((l) => /^WARNING: /.test(l)).map((l) => l.slice(9))],
    lines: [...(folder ? [folder] : []), `Circuit '${path}' -> schematic ${target} (module '${module}', ${s(drawn, 'palette symbol')} and ${s(placed, 'module symbol')}; not linked to the circuit).`,
      ...made.map((x) => `${x.path} written: the ${x.chip}'s logic, the module of its symbol.`), ...said.filter((l) => !/^WARNING: /.test(l))] };
}
