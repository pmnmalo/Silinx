// Silinx - Check Syntax of one C or C++ source of an FPGA's project (#1524, #8865): the interface's (web/js/processes.js
// checkFileSyntax) and the MCP's check_syntax of a file (server/mcp-check-file.js), the same checks and messages. A
// Silinx HLS source: HLS's checks (core/c-check.js), the RTL blackboxes it calls (core/c-blackbox.js), then, when they
// pass, the errors the making of its HDL gives (core/view-hdl.js, as the Design pane's and the flows'), so that Check
// Syntax says what HLS will refuse. The simulation's C (a test bench's, one of SystemVerilog's DPI, core/view-hdl.js
// isSimC): no HLS source, its HDL never made: checked as the DPI's C interpreter takes it (core/sv-dpi-c.js).
// Isomorphic.
import './c-hdl-ready.js';   // (viewHdl's, loaded with this)
import { checkC } from './c-check.js';
import { blackboxChecks } from './c-blackbox.js';
import { isSimC, viewHdl } from './view-hdl.js';
import { SVDPI_H } from './svdpi-h.js';

/** The checker of the C source `path` (text: its text; role: its role in the project): its name, as the console's
 *  "Analyzing <name> file" says it. */
export const cCheckerName = (path, text, role) => (isSimC(path, text, role) ? 'DPI C' : 'Silinx HLS');

/** Check Syntax of the C source `path`: { checker, top, diagnostics: [{ file, line, col, message, severity }] }. role:
 *  its role in the project; hls: the project's RTL blackboxes and headers (core/c-blackbox.js blackboxesIn's); lang,
 *  clock, family, mults, luts, room: its HDL's, as the Design pane makes it (core/view-hdl.js viewHdl's). */
export function checkCFile(path, text, { role, hls = null, lang, clock, family, mults, luts, room } = {}) {
  const src = String(text ?? '');
  if (isSimC(path, src, role)) {
    // (the DPI's C: a program, every function its own, nothing synthesized; svdpi.h Silinx's unless the project has one)
    const r = checkC(src, path, { headers: { 'svdpi.h': SVDPI_H, ...(hls?.headers || {}) }, program: true });
    return { checker: cCheckerName(path, src, role), top: null, diagnostics: r.diagnostics.map(d => ({ ...d, file: d.file || path })) };
  }
  const r = checkC(src, path);
  const diagnostics = [...r.diagnostics.map(d => ({ ...d, file: path })), ...(r.ok && hls ? blackboxChecks(r, hls) : [])];
  // (its HDL made only when HLS's checks find no error: a front end's error is the answer, no synthesis run for it)
  if (!diagnostics.some(d => d.severity === 'error')) {
    const h = viewHdl(path, src, { lang, clock, family, hls, mults, luts, room, role });
    const said = new Set(diagnostics.map(d => `${d.file}:${d.line}:${d.message}`));
    for (const d of h?.diagnostics || []) if (!said.has(`${d.file}:${d.line}:${d.message}`)) diagnostics.push(d);
  }
  return { checker: 'Silinx HLS', top: r.top, diagnostics };
}
