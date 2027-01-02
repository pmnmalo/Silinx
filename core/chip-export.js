// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A design exported for a chip's flow (#11128): checked first (core/chip-checks.js), and no file made of one with an error;
// then the files of the project (core/chip-librelane.js). The interface's Export Project (.zip)… (in a Worker) and the MCP's
// export_chip (in a thread) make the same files, with the same messages.
//
//   chipRun(sources, top, { reset }) = chipResult's answer: Check for a Chip alone
//   chipRun(sources, top, { export: { kind, period, process, evenUnchecked } }) = the same and { clock, files }
//     kind 'tinytapeout' (#11129): no files yet but `plan`, what core/tiny-tapeout.js projectOf makes them from with the title,
//     the author, the pins… given then
//     clock: its clock input's name, or null (a design with no register); files: [{ path, text }], [] with an error
//     evenUnchecked (#11192): made too when the reset was not checked to the end and nothing is wrong, the project marked so
//     (core/chip-unchecked.js); `ok` stays false and `unchecked` says why. Only what its user asked for passes it on
// Isomorphic (no DOM, no Node APIs); loaded on first use.
import { chipCheck, chipResult } from './chip-checks.js';
import { librelaneProject } from './chip-librelane.js';
import { PERIOD, processOf } from './chip-process.js';
import { isIdent } from './ident.js';
import { chipText, code } from './chip-text.js';
import { sourceLicences } from './source-licence.js';

/** The kinds of project a design is exported to a chip's flow as, and what each makes its files with. */
const MAKERS = { librelane: librelaneProject };

function chipExport(given, top, { kind = 'librelane', period = PERIOD, process = 'sky130', evenUnchecked = false } = {}) {
  // (the flat Verilog names its sources' paths in its comments: a line break in one would end the comment)
  const sources = given.map(s => ({ ...s, path: String(s.path).replace(/[\x00-\x1f\x7f\u2028\u2029]+/g, ' ') }));
  const { input, ports, ...r } = chipCheck(sources, top, { evenUnchecked, levels: kind === 'tinytapeout' }), clock = r.clocks[0]?.name ?? null;
  const refuse = (check, at, message) => { r.diags.push({ severity: 'error', file: at?.file || sources[0]?.path || '', line: at?.line || 1, col: 1, message, check, tool: 'Silinx' }); r.ok = false; };
  const may = () => r.ok || (evenUnchecked && !!r.unchecked && !r.diags.some(d => d.severity === 'error'));
  const why = r.unchecked && (r.why ?? r.unchecked);
  if (may()) {
    // (they go as they are into a file's name, LibreLane's settings and its Tcl: an escaped or an extended identifier may hold any
    // character (/, .., }, [, ;), and a project may come from someone else)
    for (const [what, name, at, written = name] of [['module', r.top, r.at, input.top], ...r.clocks.map(c => ['clock', c.name, c])]) {
      if (!isIdent(name) || !isIdent(written)) refuse('chip-name', at, `The ${what}'s name, <${name}>, goes into the files and the commands of a project for a chip: give it one of letters, digits and _ alone, not starting with a digit.`);
    }
    if (r.clocks.length > 1) refuse('chip-clocks', r.clocks[1], `The design has ${r.clocks.length} clocks: ${r.clocks.map(c => c.name).join(', ')}. Its project for a chip is made for one.`);
    else if (r.clocks[0]?.w > 1) refuse('chip-clocks', r.clocks[0], `The design's clock is a bit of <${clock}>: its project for a chip takes a clock input of one bit.`);
  }
  if (kind === 'tinytapeout') {
    const plan = may() ? tinyTapeoutPlan({ input, ports, clock, period, r, sources, refuse }) : null;
    return JSON.parse(JSON.stringify({ ...r, clock, files: [], plan: may() ? plan : null }));
  }
  const files = may() ? MAKERS[kind]({ input, clock, period, process: processOf(process), resets: r.resets, warnings: r.diags, notes: r.notes, sources, unchecked: why }) : [];
  return JSON.parse(JSON.stringify({ ...r, clock, files }));
}

// the flat module's ports, by their order, [{ flat, w }]: a name of the design's may be written another way in it (a Verilog word,
// an escaped name), and an integer has the bits its range needs
const flatPorts = text => [...text.slice(0, text.indexOf('\n);')).matchAll(/^\s+(?:input|output|inout)\s(?:wire |logic |reg |signed )*(?:\[(\d+):0\] )?(\\\S+ |[A-Za-z_][\w$]*)(?: = .*?)?,?$/gm)].map(m => ({ flat: m[2], w: +(m[1] ?? 0) + 1 }));

function tinyTapeoutPlan({ input, ports, clock, period, r, sources, refuse }) {
  const flat = flatPorts(input.text), three = new Set(r.diags.filter(d => d.check === 'chip-tristate').map(d => /<([^>]+)>/.exec(d.message)[1]));
  for (const p of ports) {
    if (p.dir === 'inout') refuse('chip-ports', null, `Port <${p.name}> is of both directions: a Tiny Tapeout pin takes an input, an output and its enable apart.`);
    else if (p.dir !== 'in' && three.has(p.name)) refuse('chip-ports', null, `Output <${p.name}> is three-state: a Tiny Tapeout output pin is always driven.`);
    else if (!p.bits.length) refuse('chip-ports', null, `Port <${p.name}> is not of bits: no pin takes it.`);
  }
  if (flat.length !== ports.length) { if (!r.diags.some(d => d.severity === 'error')) throw new Error(`the flat module has ${flat.length} ports of the design's ${ports.length}`); return null; }
  return { top: input.top, text: chipText(input.text), clock, period, unchecked: r.unchecked && (r.why ?? r.unchecked), resets: r.resets.map(({ name, high, sure, looks }) => ({ name, high, sure, ...(looks == null ? {} : { looks }) })), levels: r.levels, ports: ports.map((p, i) => ({ ...p, bits: p.bits.slice(0, flat[i].w), flat: flat[i].flat })),
    files: [...new Set(sources.map(s => s.path).filter(p => !p.startsWith('<')))], licences: sourceLicences(sources),
    said: [...r.diags.map(d => `Warning, ${code(d.file)} line ${d.line}: ${code(d.message)}`), ...r.notes.map(code)] };
}

/** What a Worker (web/js/hdl-check-worker.js), the MCP server's thread (server/chip-worker.js) and, where none starts, their
 *  callers run: the check, and with `export` the project's files. */
export const chipRun = (sources, top, { export: wanted = null, ...options } = {}) => (wanted ? chipExport(sources, top, wanted) : chipResult(sources, top, options));
