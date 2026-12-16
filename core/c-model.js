// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// View C Model (#1530), its interface's and its MCP tool's (#8644): a module's C model (core/hdl-c.js), the design
// elaborated from the project's HDL sources (a drawing's: its generated HDL), with the console's messages of the
// interface (web/js/c-model.js) and of the MCP's related_view (server/mcp-views.js).
import { compile, elaborate } from './compile.js';
import { loadPrimitives, primitiveSources } from './unisim-lazy.js';

/** The C model of the module `mod` of the HDL sources `sources` ({ path, lang, text, role }: the test benches, role sim,
 *  and what is not VHDL or Verilog left out): { ok: true, text, name (<top>_model.c), top, clock (null: combinational),
 *  message } or { ok: false, error, elaboration (true: the module does not elaborate) }. */
export async function cModelOf(sources, mod) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  const { hdlToCSafe } = await import('./hdl-c.js');
  const srcs = sources.filter((s) => (s.lang === 'vhdl' || s.lang === 'verilog') && s.role !== 'sim');
  const design = elaborate(compile([...primitiveSources(srcs), ...srcs]), mod);
  if (!design.top || design.diags.some((d) => d.severity === 'error')) return { ok: false, elaboration: true, error: `'${mod}' does not elaborate: correct it first.` };
  const r = hdlToCSafe(design);
  if (!r.ok) return { ok: false, elaboration: false, error: `the C model of '${mod}': ${r.errors.join('; ')}` };
  return { ok: true, text: r.text, name: `${r.top}_model.c`, top: r.top, clock: r.clock || null,
    message: `The C model of '${mod}': ${r.clock ? `sequential, ${r.top}_step a rising edge of ${r.clock}` : 'combinational'}.` };
}
