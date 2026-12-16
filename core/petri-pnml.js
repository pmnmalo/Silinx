// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A PNML file made a Petri net (#8613: out of web/js/petri-toolbar.js's Import PNML, for the MCP's pnml import to do what
// the editor's ⋮ ▸ PNML ⇧ does): through the import gate (#2830: no DTD, its size and nesting; its name only said, never
// part of a path), then core/petri.js fromPnml, the net keeping the current one's name, language and generated file.
import { normalizePetri, fromPnml } from './petri.js';
import { GateError, gateFile, kindOf } from './import-gate.js';

/** The net of the PNML file `name` (`bytes`, a Uint8Array) in place of `current`; an Error 'PNML: …' saying why not. */
export function pnmlNet(name, bytes, current) {
  try {
    const g = gateFile(name.replace(/[^\w.-]/g, '_'), bytes);
    if (kindOf(g.path) !== 'xml') throw new Error(`${name}: not a PNML file (.pnml or .xml)`);
    const n = fromPnml(g.text, { name: current.name });
    return normalizePetri({ ...n, lang: current.lang, generatedFile: current.generatedFile });
  } catch (e) { throw new Error(`PNML: ${e instanceof GateError ? `${name}: ${e.reason}` : e.message}`); }
}
