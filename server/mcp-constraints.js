// The MCP server's Check Constraints (#2296), the interface's process (web/js/implement.js checkUcfFile): a project's
// constraints file read in its device's format with the same checks and messages, a UCF's by ucf.js checkUcf, a PCF's,
// an LPF's, a CST's and an XDC's by core/constraints-check.js (the line the back end would stop at; the names that are no
// port of the top; a pin of no pin of the package, given twice, on no resource of the board, at another voltage than its
// bank's), each line as ConstraintSystem's in the console.
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT, diagLine, diagJson } from './mcp-util.js';
import { boardOfProject, ucfPort } from '../core/board-constraints.js';
import { constraintsFileDiagnostics } from '../core/constraints-diagnostics.js';
import { inputOnlyPins } from '../core/input-only-pins.js';
import { packagePinNames } from '../core/package-pin-names.js';
import { systemOnBench } from '../core/project-devices.js';
import { benchFileOf, readBenchModel } from '../core/bench-doc.js';
import { nodeConstraintsTarget } from '../core/bench-constraints.js';
import { psJoinedPorts } from '../core/zynq-joined-ports.js';
import { CONSTRAINTS_FILE } from '../core/flow-files.js';
import { CONSTRAINTS_EXTS } from '../packages/silinx-fpga/src/parts.js';

// the top's ports as the interface's check reads them (core/board-constraints.js ucfPort), its language; none when it
// does not elaborate
async function topPorts(name, pj) {
  if (!pj.top) return { ports: [], lang: 'vhdl' };
  try {
    const { elaborateView } = await import('./mcp-util.js');
    const { design, srcs, lib } = await elaborateView(name, { top: pj.top, device: pj.node ?? null });   // (of several devices, `node`'s own: nodeTarget's, #11532)
    const ports = (design?.top?.ports || []).map(ucfPort);
    const file = [...(lib?.modules?.values() || [])].find(m => m.name === pj.top)?.file;
    return { ports, lang: srcs?.find(s => s.path === file)?.lang || 'vhdl' };
  } catch { return { ports: [], lang: 'vhdl' }; }
}

// the project as a System's FPGA node checks its constraints file `path` (its module the top, its board and device), or
// null (not a multi-device project, not a node's file)
async function nodeTarget(name, pj, path) {
  if (!path || !systemOnBench(pj)) return null;
  const f = benchFileOf(await P.fileTree(name));
  const sys = f ? readBenchModel(await P.readFile(name, f).catch(() => ''), { path: f, project: name }).system : null;
  const target = nodeConstraintsTarget(sys, path);   // (core/bench-constraints.js: the editor's too, #6476)
  return target ? { ...pj, ...target } : null;
}

export const CONSTRAINTS_TOOLS = [
  {
    name: 'check_constraints', title: 'Check Constraints',
    description: 'Check a constraints file as Check Constraints does, in the device\'s format (UCF, PCF, LPF, CST, CCF, XDC or QSF): its errors and warnings by line: the syntax, names that are no port of the top, ports with no pin, and the pins (not in the package, given to two ports, on no resource of the board, an I/O standard at another voltage than its bank\'s).',
    inputSchema: { type: 'object', properties: { project: PROJECT, file: STR('The constraints file (default: the project\'s).') }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, file }) {
      const project = await readProject(name);
      const path = file || project.constraints;
      // (a System's FPGA node's constraints file, #5581: its module, its board and device)
      const pj = await nodeTarget(name, project, path) ?? project;
      if (!path) throw toolError(`the project '${name}' has no constraints file: give file`);
      if (!CONSTRAINTS_FILE.test(path)) throw toolError(`${path} is not a constraints file (${CONSTRAINTS_EXTS.join(', ')})`);
      let text;
      try { text = await P.readFile(name, path); } catch (e) {
        if (e.status !== 404) throw toolError(`${path} cannot be read.`);
        // (#9717: a new project's own file: named from the start, written by its first I/O Pin Planning, core/project-defaults.js)
        throw toolError(path === project.constraints || pj !== project ? `there is no constraints file yet: ${path} is made by I/O Pin Planning (pin_planning).` : `there is no file ${path} in the project '${name}'.`);
      }
      const { ports, lang } = await topPorts(name, pj);
      const { findPart, findFamily } = await import('./devices.js');
      const iostandards = findFamily(findPart(pj.device?.part)?.family || pj.device?.family)?.ioStandards || null;
      const joined = await psJoinedPorts(pj, { ports, text, read: f => P.readFile(name, f) });   // (a Zynq's ports joined to its processor, #11742)
      // (core/constraints-diagnostics.js: the interface's check, #4732)
      const diags = constraintsFileDiagnostics(path, text, { top: pj.top || null, ports, lang, device: pj.device, board: boardOfProject(pj), iostandards, inputOnly: await inputOnlyPins(pj.device), pinNames: await packagePinNames(pj.device), joined });
      const errors = diags.filter(d => d.severity === 'error'), warnings = diags.filter(d => d.severity !== 'error');
      const lines = [`Started : "Check Constraints" of ${path}.`, ...diags.map(diagLine),
        errors.length ? `Process "Check Constraints" failed (${errors.length} error(s), ${warnings.length} warning(s))`
          : `Process "Check Constraints" completed successfully${warnings.length ? ` with ${warnings.length} warning(s)` : ''}`];
      return { text: lines.join('\n'), data: { project: name, file: path, ok: !errors.length, errors: errors.map(diagJson), warnings: warnings.map(diagJson) },
        untrusted: diags.length ? 'the constraints file\'s problems, which quote it' : undefined };
    },
  },
];
