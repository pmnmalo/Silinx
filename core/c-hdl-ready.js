// Silinx - the C to HDL compiler loaded with who imports this (core/c-hdl-lazy.js): the server, a script, a test, a module the
// page itself loads late (core/c-syntax.js); and what loadCHdl() imports.
import { cToHdl } from './c-hdl.js';
import { provideCHdl } from './c-hdl-lazy.js';

provideCHdl(cToHdl);
