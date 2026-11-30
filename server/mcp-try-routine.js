// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's try_routine (#6577, #6541's phase 3a): a processor's assembly routine tried as the code editor's Try it
// does (core/try-routine.js tryRoutine, the same function): its file's node's board, its routine by its label, its input
// registers; its lines and what it changed.
import { toolError, projectText, PROJECT, STR } from './mcp-util.js';
import { mcuBoard } from '../core/system-doc.js';
import { relInNode } from '../core/system-layout.js';
import { tryRoutine, TRY_CYCLES } from '../core/try-routine.js';

// the processor node whose folder holds `file` (the project's System's), or the tool's error
async function nodeOf(name, file) {
  const { projectSystemOf } = await import('./system-plan.js');
  let model;
  try { ({ model } = await projectSystemOf(name)); } catch (e) { throw toolError(e.message); }
  const n = model.nodes.find(x => mcuBoard(x.board) && relInNode(file, x.id) != null);
  if (!n) throw toolError(`file: ${file} is in no processor node's folder of the project '${name}'`);
  return n;
}

export const TRY_TOOLS = [
  {
    name: 'try_routine', title: 'Try it an assembly routine',
    description: 'Try it a routine of a processor\'s assembly program (an Arduino\'s .asm, a PIC24\'s .s / .asm), as the code editor\'s Try it: called on the emulated CPU with its input registers until it returns; its registers and flags after, the memory and the pins it changed, its cycles.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, file: STR('The assembly file (its node\'s folder\'s).'), routine: STR('Its label.'),
      registers: { type: 'object', description: 'Its input registers: { r24: 200 } (an AVR\'s r0..r31), { W0: 5 } (a PIC24\'s W0..W14).' },
      max_cycles: { type: 'integer', description: `The most cycles it runs (default ${TRY_CYCLES}).` },
    }, required: ['project', 'file', 'routine'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, file, routine, registers = {}, max_cycles: maxCycles = TRY_CYCLES }) {
      if (!Number.isInteger(maxCycles) || maxCycles < 1 || maxCycles > 1e8) throw toolError('max_cycles: from 1 to 100000000');
      if (!registers || typeof registers !== 'object' || Array.isArray(registers)) throw toolError('registers: { name: value }');
      const n = await nodeOf(name, file);
      const source = await projectText(name, file, `no file '${file}' in the project '${name}'`);
      const r = await tryRoutine({ board: n.board, source, file, label: routine, regs: registers, maxCycles });
      if (r.error) throw toolError(r.error);
      const { lines, ...data } = r;
      return { text: lines.join('\n'), data: { project: name, file, node: n.id, ...data } };
    },
  },
];
