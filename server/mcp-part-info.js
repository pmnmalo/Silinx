// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's Part Info (#8289): a circuit part's datasheet, as the Circuit editor's Part Info dialog shows it
// (web/js/part-info.js), through the same function (core/part-datasheet.js partDatasheet): what the part is, its package
// and pins, its function and a gate IC's truth table, its supply and electrical notes, a board's chip with Show inside's
// wiring, its datasheets. A part by its type (the library's, a chip's, a project's own), or a part placed in a circuit of
// the project by its label or id.
import * as P from './projects.js';
import { toolError, readProject, STR } from './mcp-util.js';
import { isNodePart } from '../core/bench-doc.js';

export const PART_INFO_TOOLS = [
  {
    name: 'part_info', title: 'Part Info',
    description: 'A circuit part\'s datasheet, as the Circuit editor\'s Part Info shows it: what it is, its package and pins (each pin\'s direction and function), its function (a gate IC\'s logic and its gate\'s truth table), its supply and electrical notes (supply pins, delay, outputs, open inputs, its logic family\'s levels), a board\'s chip with Show inside\'s wiring (each package pin to the board\'s I/O), its datasheets. A part by its type (7400, led, fpga-basys2, chip:<part>-<package>), or a part of a circuit of the project (path) by its label or id.',
    inputSchema: { type: 'object', properties: {
      type: STR('The part\'s type (7400, led, fpga-basys2…, a project\'s own part parts/… with project).'),
      project: STR('The project whose own parts and circuits are read.'),
      path: STR('A circuit (.circ.json) of the project, with part.'),
      part: STR('A part of that circuit: its label or id (U1, LED1).'),
    }, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ type, project: name, path, part } = {}) {
      if ((type == null) === (part == null)) throw toolError('type, or path and part: one of them');
      if (part != null && (path == null || name == null)) throw toolError('part: with project and path (its circuit)');
      const C = await import('../core/circuit-parts.js');
      if (name != null) { await readProject(name); await (await import('../core/circuit-kicad.js')).useProjectParts(P, name); } else { C.setProjectParts([]); C.setModuleParts([]); }
      await (await import('../core/mcu-chip-index.js')).loadMcuChips();
      let t = type;
      if (part != null) {
        let m;
        try { m = JSON.parse(await P.readFile(name, path)); } catch (e) { throw toolError(`path: ${e.message}`); }
        const p = (m.parts ?? []).find((x) => x.id === part || x.label === part);
        if (!p) throw toolError(`no part '${part}' in ${path}: one of ${(m.parts ?? []).map((x) => x.label || x.id).join(', ') || 'none'}`);
        t = p.type;
      }
      const { partDatasheet, datasheetLines } = await import('../core/part-datasheet.js');
      // (a device's simulation's notes, #5499: core/bench-kinds.js, its engines' modules)
      const d = C.partDef(String(t)), fidelity = isNodePart(d) ? (await import('../core/bench-kinds.js')).partFidelity(d) : null;
      const s = partDatasheet(String(t), { fidelity });
      if (!s) throw toolError(`no part '${t}' (circuit_parts lists them)`);
      return { text: datasheetLines(s).join('\n'), data: s, untrusted: /^(parts\/|module:)/.test(s.type) ? 'the project\'s own part\'s names and texts' : undefined };
    },
  },
];
