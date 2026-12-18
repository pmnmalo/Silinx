// The MCP server's Check of a drawing (server/mcp.js, #2674, #2803), as its editor's toolbar checks it: an ASM chart's
// Validate (core/asm.js), a state diagram's Check (core/fsm.js validateFsm), a Petri net's Check (core/petri-analysis.js
// checkPetri: its validation and its token game's transitions that never fire and deadlocks), a circuit's (core/circuit-check.js, #3897), a
// schematic's (its netlist and its HDL generation, #6854), a part package's (core/part-try.js partCheck, #8643).
import { toolError, STR, PROJECT, projectText, readProject, systemFileArg } from './mcp-util.js';

const KINDS = [
  { re: /\.asm\.json$/i, what: 'Validate', check: async m => (await import('../core/asm.js')).validate(m) },
  { re: /\.fsm\.json$/i, what: 'Check State Diagram', check: async m => (await import('../core/fsm.js')).validateFsm(m) },
  { re: /\.pn\.json$/i, what: 'Check Petri Net', check: async m => (await import('../core/petri-analysis.js')).checkPetri(m) },
  // a circuit's (#3897): its shorts, unpowered ICs, floating inputs, parts and wires that join nothing
  // (with the project's modules: its KiCad parts modelled by one checked against it, #4283)
  // a register map's (#5288): its names, addresses, widths, accesses, resets
  { re: /\.regs\.json$/i, what: 'Check Register Map', check: async m => { const R = await import('../core/regmap.js'); return R.checkRegmap(R.normalizeRegmap(m)); } },
  // a schematic's (#6854): its editor's Check, the netlist's problems and its HDL generation's (web/js/sch-check.js), in
  // its language, with the project's modules
  { re: /\.sch\.json$/i, what: 'Check Schematic', check: async (m, ctx) => { const S = await import('../core/schdoc.js'); const modules = ctx.modules ?? {}; const doc = S.normalizeDoc(m, { modules }); return S.generateHdl(doc, { lang: doc.lang, modules }).diagnostics; } },
  // a part package's (#8643): its editor's Check, its draft's problems and a state machine's or a module's deeper check
  { re: /\.silinx-part\.json$/i, what: 'Check Part', check: async m => (await import('../core/part-try.js')).partCheck(m) },
  { re: /\.circ\.json$/i, what: 'Check Circuit', check: async (m, ctx) => (await import('../core/circuit-check.js')).checkCircuit((await import('../core/circuit.js')).normalizeCircuit(m), undefined, { modules: ctx.modules ?? null, runner: ctx.runner ?? null, path: ctx.path ?? null, bench: ctx.bench ?? null, signals: ctx.signals ?? null }) },
];
// the item a message is about (the editor selects it when the message is clicked)
const itemOf = d => d.ref?.id ?? d.nodeId ?? d.state ?? d.transition ?? null;

/** A drawing's Check (its model, `file` its path): { lines: the console's, errors, warnings: { message, item } } (null: not
 *  a drawing checked here). Also a shared drawing's after a merge (#3183, follow_project). ctx.modules: the project's, a
 *  circuit's KiCad parts modelled by one of them checked against it (#4283). */
export async function checkDrawing(file, m, ctx = {}) {
  const kind = KINDS.find(k => k.re.test(file));
  if (!kind) return null;
  const diags = (await kind.check(m, { ...ctx, path: file })).filter(d => d.severity === 'error' || d.severity === 'warning');
  const errors = diags.filter(d => d.severity === 'error'), warnings = diags.filter(d => d.severity === 'warning');
  const base = file.split('/').pop();
  const lines = [...diags.map(d => `${d.severity === 'error' ? 'ERROR' : 'WARNING'}: ${d.message}`),
    errors.length ? `Process "${kind.what}" of ${base} failed (${errors.length} error(s), ${warnings.length} warning(s)).`
      : `Process "${kind.what}" of ${base} completed successfully${warnings.length ? ` with ${warnings.length} warning(s)` : ''}.`];
  const json = d => ({ message: d.message, item: itemOf(d) });
  return { lines, errors: errors.map(json), warnings: warnings.map(json) };
}

// whether `file` is the project `name`'s bench checked as Check Bench checks it (#6590): a bench of several devices' or a
// processor board's (bench.circ.json, #6788); a System document of before named once its migration made its bench (only
// the migration reads one, #7925). The bench's own circuit check is edit_circuit's result's, as its editor's Check
async function isBench(name, file) {
  const D = await import('../core/bench-doc.js');
  if (D.isSystemFile(file)) return true;   // (one not migrated refused by Check Bench: not the project's bench)
  if (!D.isSystemSource(await systemFileArg(name, file))) return false;
  return (await import('../core/project-devices.js')).systemOnBench(await readProject(name));
}

// the signals at a single device's bench's board or chip (#8070, core/bench-signals.js): { signals, lines }, or null (not its
// bench, no device on it)
async function benchSignals(name, file, m) {
  const { singleBenchSystem } = await import('../core/project-bench-model.js');
  const { normalizeCircuit } = await import('../core/circuit.js');
  const c = normalizeCircuit(m), sys = singleBenchSystem(await readProject(name), c, file);
  if (!sys) return null;
  const { withNodePins } = await import('../core/bench-constraints.js');
  const { constraintsTexts } = await import('./bench-constraints.js');
  const { partSignals, signalLines } = await import('../core/bench-signals.js');
  const P = await import('./projects.js');
  const tried = withNodePins(sys, await constraintsTexts(name, sys, await P.fileTree(name))).system, signals = partSignals(tried, c);
  return { signals, lines: signalLines(c, signals), sys: tried, circuit: c };
}

export const CHECK_TOOLS = [
  {
    name: 'check_drawing', title: 'Check a drawing',
    description: 'Check an ASM chart (.asm.json: Validate), a state diagram (.fsm.json), a Petri net (.pn.json: dead transitions, deadlocks), a circuit (.circ.json: shorts, unpowered ICs, floating inputs, loose parts, wires), a register map (.regs.json), a schematic (.sch.json: its netlist\'s, HDL\'s) or a part (.silinx-part.json) as its editor\'s Check: errors, warnings. A multi-device bench: Check Bench\'s, its build plan. A bench: first, the signals at its FPGA boards and chips (Signals at …).',
    inputSchema: { type: 'object', properties: { project: PROJECT, file: STR('A drawing or part (src/ctl.pn.json).'),
      boards: { type: 'boolean', description: 'The bench: its devices\' connected boards by USB id, as Connected Boards.' },
      inside: { type: 'boolean', description: 'A bench: its boards\' chips wired to their I/O, as Show inside draws them (Inside …).' } }, required: ['project', 'file'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, file, boards, inside }) {
      // (a multi-device project's bench, a processor board's assembly, a System document of before: Check Bench's, the System's
      // checks with the bench's own, #6590)
      if (await isBench(name, file)) return (await import('./mcp-bench.js')).checkBench(name, file, { boards: !!boards, inside: !!inside });
      if (boards !== undefined) throw toolError('boards: the bench only (its devices\' connected boards)');
      if (inside !== undefined && !/\.circ\.json$/i.test(file)) throw toolError('inside: a circuit only (.circ.json: its boards\' chips)');
      const kind = KINDS.find(k => k.re.test(file));
      if (!kind) throw toolError(`'${file}' is not an ASM chart, a state diagram, a Petri net, a circuit, a register map, a schematic or a part (.asm.json, .fsm.json, .pn.json, .circ.json, .regs.json, .sch.json, .silinx-part.json)`);
      let m;
      const text = await projectText(name, file, `no drawing '${file}' in the project '${name}'`);
      try { m = JSON.parse(text); } catch { throw toolError(`no drawing '${file}' in the project '${name}'`); }
      // (a circuit's parts: the project's KiCad parts too, #4280)
      let ctx = {};
      if (/\.sch\.json$/i.test(file)) ctx = { modules: await (await import('./drawing-sync.js')).projectModules(await import('./projects.js'), name) };
      if (/\.circ\.json$/i.test(file)) {
        const P = await import('./projects.js');
        await (await import('../core/circuit-kicad.js')).useProjectParts(P, name);
        ctx = await (await import('./drawing-sync.js')).projectHdl(P, name);   // (its modules and their live models, #4283, #4284)
      }
      // (a single device's bench: the design's signals at its board's parts or its chip's pins, as its drawing shows them, #8070;
      // its check's too: a port on another kind's part, #8356)
      const sig = /\.circ\.json$/i.test(file) ? await benchSignals(name, file, m) : null;
      const { lines, errors, warnings } = await checkDrawing(file, m, { ...ctx, signals: sig?.signals ?? null });
      // (Show inside's, #8225: its board's chip wired to its I/O by its constraints)
      const W = inside && sig ? await import('../core/board-chip-wiring.js') : null;
      const ins = W ? W.insideLines(sig.circuit, sig.signals, sig.sys) : [];
      return { text: [...(sig?.lines ?? []), ...ins, ...lines].join('\n'), data: { project: name, file, ok: !errors.length, errors, warnings, ...(sig ? { signals: sig.signals } : {}), ...(W ? { inside: W.insideData(sig.circuit, sig.signals, sig.sys) } : {}) }, isError: false,
        untrusted: errors.length || warnings.length ? 'the drawing\'s problems, which quote its names' : undefined };
    },
  },
];
