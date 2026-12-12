// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A netlist model's elaboration errors (a cell or an entity with no model, which would run as an empty black box): the
// Board Emulator's and Simulate's "Run anyway?" (web/js/viewers.js), Try it's on a bench FPGA's model (#8135,
// web/js/system-emu-open.js) and the MCP's try_it's warning (server/mcp-system-sim.js) say them the same way.
//
//   const errs = modelErrors(net, 'top'); if (errs.length) confirm(runAnywayText(errs))
import { compile, elaborate } from './compile.js';
import { primitiveSources } from './unisim.js';

const isError = d => (d.severity || 'error') === 'error';

/** The errors (diagnostics, each once) of the netlist `net` ({ path, lang, text }) elaborated with its device's
 *  primitives, its top `mod`; [] when none. */
export function modelErrors(net, mod) {
  const lib = compile([...primitiveSources([net]), net]);
  let design = null;
  try { design = elaborate(lib, mod); } catch (e) { return [{ severity: 'error', message: e.message }]; }
  const seen = new Set();
  return [...lib.errors, ...(design?.diags || [])].filter(isError)
    .filter(d => { const k = `${d.file}:${d.line}:${d.message}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** The errors `errs` in words: how many, how many of them a cell or an entity with no model. */
export function elabErrorsText(errs) {
  const missing = errs.filter(d => /not found/.test(d.message)).length;
  return `${errs.length} elaboration error(s)${missing ? `, ${missing} of them instances of cells or entities that have no model (they would do nothing)` : ''}`;
}

/** The question of a run on a design with the errors `errs` (the first five listed). */
export const runAnywayText = errs => `The design has ${elabErrorsText(errs)}:\n\n`
  + `${errs.slice(0, 5).map(d => `• ${d.message}`).join('\n')}${errs.length > 5 ? '\n• …' : ''}\n\nThe results will not match the hardware. Run anyway?`;
