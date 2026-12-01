// Silinx - the document a new project made from an example opens on (#6786): its circuit. The bench (bench/bench.circ.json,
// a System's or a Board project's; shield/shield.circ.json, a Board project's of before till it opens, #6788), or else
// its top's circuit, or
// in a Circuit project its first circuit; none for an example with none (an FPGA example's Design Summary, a processor
// board's program, as before). New Project's (web/js/wizards.js, web/js/processor-new.js) and the MCP's
// new_project_from_example.
import { systemFileOf, isSystemFile } from './system-doc.js';

const CIRCUIT = /\.circ\.json$/i;

/** The path of the circuit a project made from an example opens on, or null. `files`: its files' paths; `top`: its top;
 *  `circuitProject`: a Circuit project (its drawings its design, core/project-kind.js isDesignOnly). */
export function firstDocument(files = [], { top = '', circuitProject = false } = {}) {
  const bench = systemFileOf(files.filter((f) => !isSystemFile(f)));   // (a System document's project: its bench too)
  if (bench) return bench;
  const circuits = files.filter((f) => CIRCUIT.test(f)).sort();
  return circuits.find((f) => f.replace(/^.*\//, '').replace(CIRCUIT, '') === top) ?? (circuitProject ? circuits[0] : null) ?? null;
}

/** What the MCP's new_project_from_example says of it (for open_in_editor): '' when none. */
export const opensText = (opens) => (opens ? ` New Project opens it on ${opens}.` : '');
