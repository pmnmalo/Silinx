// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A design exported for a chip's flow (#11128): checked first (core/chip-checks.js), and no file made of one with an error;
// then the files of the project (core/chip-librelane.js). The interface's Export Project (.zip)… (in a Worker) and the MCP's
// export_chip (in a thread) make the same files, with the same messages.
//
//   chipRun(sources, top, { reset }) = chipResult's answer: Check for a Chip alone
//   chipRun(sources, top, { export: { kind, period, process } }) = the same and { clock, files }
//     clock: its clock input's name, or null (a design with no register); files: [{ path, text }], [] with an error
// Isomorphic (no DOM, no Node APIs); loaded on first use.
import { chipCheck, chipResult } from './chip-checks.js';
import { librelaneProject } from './chip-librelane.js';
import { PERIOD, processOf } from './chip-process.js';
import { isIdent } from './ident.js';

/** The kinds of project a design is exported to a chip's flow as, and what each makes its files with. */
const MAKERS = { librelane: librelaneProject };

function chipExport(given, top, { kind = 'librelane', period = PERIOD, process = 'sky130' } = {}) {
  // (the flat Verilog names its sources' paths in its comments: a line break in one would end the comment)
  const sources = given.map(s => ({ ...s, path: String(s.path).replace(/[\x00-\x1f\x7f\u2028\u2029]+/g, ' ') }));
  const { input, ...r } = chipCheck(sources, top), clock = r.clocks[0]?.name ?? null;
  const refuse = (check, at, message) => { r.diags.push({ severity: 'error', file: at?.file || sources[0]?.path || '', line: at?.line || 1, col: 1, message, check, tool: 'Silinx' }); r.ok = false; };
  if (r.ok) {
    // (they go as they are into a file's name, LibreLane's settings and its Tcl: an escaped or an extended identifier may hold any
    // character (/, .., }, [, ;), and a project may come from someone else)
    for (const [what, name, at, written = name] of [['module', r.top, r.at, input.top], ...r.clocks.map(c => ['clock', c.name, c])]) {
      if (!isIdent(name) || !isIdent(written)) refuse('chip-name', at, `The ${what}'s name, <${name}>, goes into the files and the commands of a project for a chip: give it one of letters, digits and _ alone, not starting with a digit.`);
    }
    if (r.clocks.length > 1) refuse('chip-clocks', r.clocks[1], `The design has ${r.clocks.length} clocks: ${r.clocks.map(c => c.name).join(', ')}. Its project for a chip is made for one.`);
    else if (r.clocks[0]?.w > 1) refuse('chip-clocks', r.clocks[0], `The design's clock is a bit of <${clock}>: its project for a chip takes a clock input of one bit.`);
  }
  const files = r.ok ? MAKERS[kind]({ input, clock, period, process: processOf(process), resets: r.resets, warnings: r.diags, notes: r.notes, sources }) : [];
  return JSON.parse(JSON.stringify({ ...r, clock, files }));
}

/** What a Worker (web/js/hdl-check-worker.js), the MCP server's thread (server/chip-worker.js) and, where none starts, their
 *  callers run: the check, and with `export` the project's files. */
export const chipRun = (sources, top, { export: wanted = null, ...options } = {}) => (wanted ? chipExport(sources, top, wanted) : chipResult(sources, top, options));
