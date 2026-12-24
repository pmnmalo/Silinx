// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's try_it (server/mcp-try-it.js) of the files whose Try it the interface has in their own editors (#9243),
// through the same functions: a truth table or a Boolean algebra (core/table-try.js, as web/js/tt-try.js), a Petri net's
// clock steps from its initial marking (core/petri.js clockStep, as web/js/petri-sim.js), an HDL source's module as its
// RTL schematic simulated live (core/hdl-try.js chooses it, as web/js/try-hdl.js). One that cannot be tried says why.
import { benchIds, clip, diagLine, projectText, readProject, toolError, viewSourcesOf } from './mcp-util.js';
import { inputsOf, pairs } from './mcp-simulate-drawing.js';

const drawingOf = async (name, file) => {
  const none = `no drawing '${file}' in the project '${name}'`;
  try { return JSON.parse(await projectText(name, file, none)); } catch (e) { throw e.toolError ? e : toolError(none); }
};
const numbers = (o) => Object.fromEntries(Object.entries(o).map(([n, v]) => [n, Number(v)]));

/** The truth table or Boolean algebra `file` of the project `name`: per step its row, its outputs, those left free there. */
export async function tryTable(name, file, cycles) {
  const { prepareTableTry, tableTryStep } = await import('../core/table-try.js');
  const { sim, errors } = prepareTableTry(await drawingOf(name, file));
  if (errors) throw toolError(['The table cannot be tried: correct its errors first', ...errors.map((e) => `ERROR: ${e}`)].join('\n'));
  const ins = sim.m.inputs.map((n) => ({ name: n, width: 1 })), outs = sim.m.outputs.map((n) => ({ name: n, width: 1 }));
  const vectors = inputsOf(cycles, ins);
  const lines = [`${file.split('/').pop()}: ${vectors.length} step(s), combinational (no clock):`];
  const rows = vectors.map((v, k) => {
    const r = tableTryStep(sim, v);
    lines.push(`step ${k}: inputs ${pairs(ins, v)}; row ${r.row}; outputs ${pairs(outs, r.outputs)}${r.dontCares.length ? `; don't cares ${r.dontCares.join(', ')}` : ''}`);
    return { cycle: k, inputs: numbers(v), ...r };
  });
  return { text: clip(lines.join('\n')), data: { project: name, file, kind: 'table', cycles: rows }, isError: false };
}

/** The Petri net `file` of the project `name`: per clock step the transitions fired, its outputs, its marking after it. */
export async function tryPetri(name, file, cycles) {
  const { clockStep, initialMarking, isDeadlock, normalizePetri, outputsOf, petriErrors } = await import('../core/petri.js');
  const m = normalizePetri(await drawingOf(name, file));
  const errs = petriErrors(m);
  if (errs.length) throw toolError(['The Petri net cannot be tried: correct its errors first', ...errs.map((d) => `ERROR: ${d.message}`)].join('\n'));
  const vectors = inputsOf(cycles, m.inputs);
  const named = (marking) => Object.fromEntries(m.places.map((p) => [p.name, marking[p.id] || 0]));
  const text = (o) => Object.entries(o).map(([n, v]) => `${n}=${v}`).join(' ') || 'none';
  let marking = initialMarking(m);
  const lines = [`${file.split('/').pop()} from its initial marking (${text(named(marking))}), ${vectors.length} clock cycle(s):`];
  const rows = vectors.map((v, k) => {
    const r = clockStep(m, marking, v);
    marking = r.marking;
    const outputs = outputsOf(m, marking, r.fired), fired = r.fired.map((id) => m.transitions.find((t) => t.id === id).name), deadlock = isDeadlock(m, marking);
    lines.push(`cycle ${k}: inputs ${pairs(m.inputs, v)}; ${fired.length ? `fired ${fired.join(', ')}` : 'nothing fires'}; marking ${text(named(marking))}; outputs ${pairs(m.outputs, outputs)}${deadlock ? '; deadlock: no transition can fire, whatever the inputs' : ''}`);
    return { cycle: k, inputs: numbers(v), fired, marking: named(marking), outputs: numbers(outputs), deadlock };
  });
  return { text: clip(lines.join('\n')), data: { project: name, file, kind: 'petri', cycles: rows }, isError: false };
}

/** The module `module` (none given: core/hdl-try.js moduleToTry's) of the HDL source `file` of the project `name`, its RTL
 *  schematic stepped as a schematic's Try it. */
export async function tryHdlModule(name, file, cycles, module = null) {
  await projectText(name, file, `no file '${file}' in the project '${name}'`);
  const project = await readProject(name);
  const [{ compile, elaborate }, { primitiveSources }, { moduleToTry }, { schematicFromHdl, modulesFromLibrary }, { instanceGenerics }, { stepSchematic }] = await Promise.all([
    import('../core/compile.js'), import('../core/unisim.js'), import('../core/hdl-try.js'), import('../core/schdoc.js'), import('../core/schlive.js'), import('./mcp-simulate-schematic.js')]);
  // (its own device's modules before others of their names, #10308)
  const { deviceSources } = await import('../core/device-sources.js');
  const { nodeOfPath } = await import('../core/bench-layout.js');
  const device = nodeOfPath(file, await benchIds(name, project));
  const every = deviceSources(await viewSourcesOf(name, project, true), device);
  const own = [...compile(every).modules.values()].filter((m) => (m.archFile || m.file) === file)
    .map((m) => ({ name: m.name, file, line: m.loc?.line || 1, role: (project.files || []).find((f) => f.path === m.file)?.role || 'design' }));
  const asked = module == null ? own : own.filter((m) => m.name.toLowerCase() === String(module).toLowerCase());
  if (own.length && !asked.length) throw toolError(`module: no module '${module}' in ${file} (${own.map((m) => m.name).join(', ')})`);
  const t = moduleToTry(asked, file);
  if (t.reason) throw toolError(t.reason);
  const srcs = deviceSources(await viewSourcesOf(name, project, false), device), all = [...primitiveSources(srcs), ...srcs];
  const lib = compile(all), design = elaborate(lib, t.module);
  const errors = [...new Set([...lib.errors, ...design.diags].filter((d) => d.severity === 'error').map(diagLine))];
  if (!design.top || errors.length) throw toolError([`The RTL schematic of ${t.module} cannot be tried: correct its errors first`, ...errors].join('\n'));
  const sources = Object.fromEntries(all.map((s) => [s.path, s.text]));
  const modules = modulesFromLibrary(lib, { sources, asWritten: true }), lang = design.top.mod?.lang;
  const doc = await schematicFromHdl(design.top, { sources, modules, lang });
  const { lines, rows, warnings } = await stepSchematic(doc, { modules, sources: all, lang, generics: instanceGenerics(design.top) }, cycles, `${t.module} (its RTL schematic)`, inputsOf);
  return { text: clip([...warnings.map((w) => `WARNING: ${w}`), ...lines].join('\n')), data: { project: name, file, kind: 'hdl', module: t.module, warnings, cycles: rows }, isError: false };
}
