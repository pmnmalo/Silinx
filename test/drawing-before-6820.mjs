// A drawing as Silinx wrote it before #6820 (#6836's tests, the examples being VHDL-2008, #6841): its model without its
// VHDL standard, its HDL VHDL-93's (its combinational processes' sensitivity lists), stamped as Silinx stamps it.
import { viewHdl } from '../core/view-hdl.js';
import { drawingHash, stampHdl } from '../core/hdl-cache.js';

/** { drawing: its JSON, hdl: its HDL file's text } of the drawing `path` (its JSON `text`) as before #6820. */
export async function drawingBefore6820(path, text) {
  const m = JSON.parse(text);
  delete m.vhdlStandard;
  const r = viewHdl(path, JSON.stringify(m), { linked: () => false });
  return { drawing: JSON.stringify(m, null, /\.sch\.json$/i.test(path) ? 1 : 2), hdl: await stampHdl(r.text, await drawingHash(m), 'vhdl') };
}
