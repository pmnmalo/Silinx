// Silinx - the document a new project made from an example opens on (#6786): its circuit. Its top's circuit (an FPGA
// example's breadboard), else the bench (bench.circ.json: every project's since #6834; shield/shield.circ.json, a
// single device project's of before till it opens, #6788), else in a Circuit project its first circuit; none for a project with
// none (a processor board's program, as before). New Project's (web/js/wizards.js, web/js/processor-new.js) and the MCP's
// new_project_from_example.
import { systemFileOf, isSystemFile } from './system-doc.js';

const CIRCUIT = /\.circ\.json$/i;

/** The path of the circuit a project made from an example opens on, or null. `files`: its files' paths; `top`: its top;
 *  `circuitProject`: a project with no device on its bench (its drawings its design, core/project-devices.js noDevice). */
export function firstDocument(files = [], { top = '', circuitProject = false } = {}) {
  const bench = systemFileOf(files.filter((f) => !isSystemFile(f)));   // (a System document's project: its bench too)
  const circuits = files.filter((f) => CIRCUIT.test(f) && f !== bench).sort();
  // (its top's circuit first, the bench else: every project has one since #6834, an FPGA example's Basys2 alone on it)
  return (top && circuits.find((f) => f.replace(/^.*\//, '').replace(CIRCUIT, '') === top)) || bench || (circuitProject ? circuits[0] : null) || null;
}

/** What the MCP's new_project_from_example says of it (for open_in_editor): '' when none. */
export const opensText = (opens) => (opens ? ` New Project opens it on ${opens}.` : '');
