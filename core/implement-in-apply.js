// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Implement in… applied over a project store `P` (#7196: core/implement-in.js's plan; the MCP's implement_in, the Circuit
// editor's menu, through the page's store): the bench written without the chip and its wires; the FPGA's constraints
// file with the ports' pins (a multi-device project's node's, a single device project's own); the module moved into the
// device, as Move to ▸ does (#7724, core/module-moves.js): its files into the device's folder, an FPGA's and a
// microcontroller's alike; one the bench still uses (another chip of it) asked about first, as Move to ▸ asks (`keep`: a
// copy <module>_<device> for the device, or the module into the Library, the device listing it); a Library module listed
// by the device (#7428); a drawing's code made again in its language (core/drawing-sync.js). The device's top not
// changed. All of it or nothing (core/take-back.js): a write that fails has the others taken back; in a store with
// `commitChange`, one noted change (core/whole-change.js, #11672): one a stop leaves halfway is settled at the project's next
// opening. Isomorphic module.
import { implementInPlan, benchDevices, IMPLEMENT_IN } from './implement-in.js';
import { normalizeCircuit } from './circuit.js';
import { partDef } from './circuit-parts.js';
import { benchModelOf, BENCH_PATH } from './bench-doc.js';
import { nodeConstraintsPath, pinsText } from './bench-constraints.js';
import { systemOnBench } from './project-devices.js';
import { sourceTypesOf } from './source-types.js';
import { allOrNothing } from './take-back.js';
import { asOneChange } from './whole-change.js';
import { VIEW_RE as VIEW } from './drawing-kinds.js';

const LANGS = { vhdl: 'vhdl', verilog: 'verilog' };

/**
 * The chip `chip` of the project `name`'s bench implemented in its device `device`: { lines (the console's), moved
 * ([from, to]), constraints (its path, or null) }; an Error with the plan's refusal, nothing written,
 * or of the write that failed, what was done before it taken back.
 */
export function implementIn(P, name, chip, device, opts) {
  const run = (p) => implement(p, name, chip, device, opts);
  return P.commitChange ? asOneChange(P, name, (r) => ({ op: 'implement', from: r.module, to: r.device }), run) : allOrNothing(P, name, run);
}

async function implement(P, name, chip, device, { keep = null } = {}) {
  const pj = await P.readProject(name);
  await (await import('./circuit-kicad.js')).useProjectParts(P, name);   // (the project's modules as parts)
  const m = normalizeCircuit(JSON.parse(await P.readFile(name, BENCH_PATH)));
  const tree = await P.fileTree(name);
  // (its source: a drawing's module, the drawing that makes its file; else a hand-written one)
  const c = m.parts.find((p) => p.id === chip || String(p.label ?? '') === chip);
  const file = c && typeof partDef(c.type)?.fromModule === 'string' ? partDef(c.type).fromModule : null;
  // (a drawing of the bench has no HDL file: its chip's module made from the drawing itself, #8219)
  let drawing = file && VIEW.test(file) ? file : null;
  for (const f of file && !drawing ? tree.filter((x) => VIEW.test(x)) : []) {
    try { if (JSON.parse(await P.readFile(name, f)).generatedFile === file) { drawing = f; break; } } catch { /* not read */ }
  }
  // (a circuit into an FPGA, #8042: the guard's refusal first, before anything is written, a Library circuit only listed by
  // the device too)
  const target = benchDevices(m).find((x) => x.id === device || x.part === device);
  const targetDevice = target?.board ? (await import('./devices.js')).resolveBoard(target.board)?.device ?? null : null;
  // (a kind of device with its list of sources, an FPGA's: a microcontroller's is its architecture's, its drawings its own)
  const why = drawing && sourceTypesOf(target?.kind).length ? (await import('./source-guard.js')).sourceRefusal(target.kind, drawing, { device: targetDevice }) : null;
  if (why) throw new Error(why);
  const plan = implementInPlan(m, chip, device, { source: drawing ? 'drawing' : 'hdl' });
  if (plan.error) throw new Error(plan.error);
  const dev = plan.device, lines = [], moved = [];
  const sys = systemOnBench(pj) ? benchModelOf(m, { defOf: partDef }) : null, node = sys?.nodes.find((n) => n.id === dev.id);
  // (a Library module: listed by a multi-device project's device, its source where it is, #7197, #7428)
  const { placeOfFile, LIBRARY } = await import('./module-places.js');
  const listed = sys && plan.file && placeOfFile(plan.file) === LIBRARY && (IMPLEMENT_IN.hdl.includes(dev.kind) || !!drawing);   // (a microcontroller's a drawing)
  if (listed) {
    const mods = node.modules ?? [];
    const has = mods.some((x) => x.toLowerCase() === plan.module.toLowerCase());
    if (!has) {
      const r = (await import('./bench-node.js')).setNodeProps(plan.model, dev.part, { modules: [...mods, plan.module] });
      if (r.error) throw new Error(r.error);
      plan.model = r.model;
    }
    lines.push(`${plan.module} placed in ${dev.id}: its Modules ${has ? 'had it already' : `now ${[...mods, plan.module].join(', ')}`} (its source ${plan.file} where it is)`);
  }
  // (a module of the bench or of another device: moved into this one, Move to ▸'s (#7724): asked about first when the bench
  // keeps another chip of it; the bench written without the chip before, put back as it was when the move is refused)
  const place = sys ? dev.id : (await import('./import-source.js')).deviceDir(pj) ?? dev.id;
  let into = null;
  if (plan.file && !listed && ![place, LIBRARY].includes(placeOfFile(plan.file))) {
    const others = plan.model.parts.filter((p) => String(p.type).toLowerCase() === `module:${plan.module}`.toLowerCase()).map((p) => p.label || p.id);
    const M = await import('./module-moves.js');
    if (others.length && !keep) throw Object.assign(new Error(`${M.inUseText(plan.module, placeOfFile(plan.file), others.map((x) => `${x} on the bench`))}.`), { rename: true, inUse: others });
    const old = await P.readFile(name, BENCH_PATH);
    await P.writeFile(name, BENCH_PATH, JSON.stringify(plan.model, null, 2));
    try { into = await M.moveModule(P, name, plan.module, place, { keep: others.length ? keep : null, at: placeOfFile(plan.file) }); } catch (e) { await P.writeFile(name, BENCH_PATH, old); throw e; }
    moved.push(...(into.moved ?? []));
    lines.push(into.message);
    plan.model = normalizeCircuit(JSON.parse(await P.readFile(name, BENCH_PATH)));
  }
  // (a drawing's code in the device's language: an FPGA's VHDL or Verilog; a microcontroller's, its node's C made from it)
  // (moved: its language and its code Move to ▸'s)
  const at = drawing && !into ? drawing : null;
  const hdl = IMPLEMENT_IN.hdl.includes(dev.kind), lang = LANGS[node?.lang ?? (hdl ? pj.preferredLanguage : null)];
  if (at && lang && !listed) {   // (a listed drawing kept in its language: other devices may use it)
    const d = JSON.parse(await P.readFile(name, at));
    if (d.lang && d.lang !== lang) { await P.writeFile(name, at, JSON.stringify({ ...d, lang }, null, 2)); lines.push(`${at}: its HDL now in ${lang === 'verilog' ? 'Verilog' : 'VHDL'}, ${dev.id}'s language`); }
  }
  if (at) for (const l of (await (await import('./drawing-sync.js')).syncDrawing(P, name, at))?.messages ?? []) lines.push(l);
  // (an FPGA: its constraints file, the ports on their pins)
  let constraints = null;
  if (hdl && Object.keys(plan.pins).length) {
    const n = node ?? { id: dev.id, kind: 'fpga', board: dev.board, module: pj.top || plan.module, constraints: pj.constraints || null };
    constraints = nodeConstraintsPath(n, tree);
    const text = tree.includes(constraints) ? await P.readFile(name, constraints) : null;
    await P.writeFile(name, constraints, pinsText(n, text, plan.pins));
    if (!sys && !pj.constraints) await P.updateProject(name, (p) => ({ ...p, constraints }));
    // (a node with no constraints file named: this one, its part's, not one named after a top it may get later)
    if (sys && !node.constraints) plan.model.parts = plan.model.parts.map((p) => (p.id === dev.part ? { ...p, constraints } : p));
    lines.push(`${constraints}: ${Object.entries(plan.pins).map(([k, v]) => `${k} on ${v}`).join(', ')}`);
  }
  await P.writeFile(name, BENCH_PATH, JSON.stringify(plan.model, null, 2));
  lines.unshift(`${c.id} (${plan.module}) implemented in ${dev.id}: removed from the bench with ${plan.wires.length} wire(s); instantiate ${plan.module} in ${dev.id}'s top to use it`);
  return { lines, moved, constraints, device: dev.id, module: plan.module };
}
