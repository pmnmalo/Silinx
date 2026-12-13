// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A source as Remove takes it (#8302: out of web/js/design-remove.js, which the page loads when a source is removed, so that
// its start-up holds none of it; the menus build their Remove's sources with it as they open).
import { designState } from './state-design.js';

/** A source as Remove takes it ({ file, hdl }): with `pair`, a module's (its drawing and the drawing's HDL file together,
 *  whichever of the two `file` is), else the one file. */
export function removal(file, pair = true) {
  const drawing = pair ? designState.hdlToSch?.[file] || (designState.schOwners?.[file] ? file : null) : null;
  const hdl = drawing ? designState.schOwners?.[drawing] : null;
  return hdl ? { file: drawing, hdl } : { file, hdl: null };
}
