// Moved to core/xise.js (#3541: the browser's page imports it too, and web/js imports nothing of server/); the
// server's modules import it from here as before. With the C to HDL compiler, which exportCSources needs (#10998): core/xise.js
// leaves it to its callers, the page loading it late (core/c-hdl-lazy.js).
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
export * from '../core/xise.js';
