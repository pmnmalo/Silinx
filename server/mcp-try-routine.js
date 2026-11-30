// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's try_routine (#6577, #6592, #6541's phase 3): a processor's assembly routine, or a C function of an
// Arduino's sketch, tried as the code editor's Try it does (core/try-routine.js tryRoutine, core/try-c.js tryCFunction:
// the same functions; a sketch built by the local server's avr-gcc, server/avr-gcc.js): its file's node's board, its
// routine by its label and its input registers, or its function and its arguments; its lines and what it changed.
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

// a C function of the node's sketch (its folder's files) tried: built by the local server's avr-gcc, a trusted project's
async function tryC(name, n, file, fn, args, maxCycles) {
  const P = await import('./projects.js');
  const { isTrusted, untrustedMessage } = await import('../core/trust.js');
  const pj = await P.readProject(name);
  if (!isTrusted(pj)) throw toolError(untrustedMessage(name, 'avr-gcc', pj));
  const { nodeSketch } = await import('../core/avr-compile.js');
  const sketch = nodeSketch(n, await P.fileTree(name));
  if (sketch.error) throw toolError(sketch.error);
  const files = {};
  for (const f of sketch.sources) files[relInNode(f, n.id)] = await P.readFile(name, f);
  const { serverAvrGcc } = await import('./avr-gcc.js');
  const { buildTryProgram } = await import('../core/try-c-build.js');
  const { tryCFunction } = await import('../core/try-c.js');
  const gcc = await serverAvrGcc({ log: () => {} });
  const r = await tryCFunction({ build: o => buildTryProgram(gcc, o), board: n.board, files, main: relInNode(sketch.main, n.id), file: relInNode(file, n.id), fn, args, maxCycles });
  if (r.error) throw toolError(r.error);
  const { lines, ...data } = r;
  return { text: lines.join('\n'), data: { project: name, file, node: n.id, ...data } };
}

export const TRY_TOOLS = [
  {
    name: 'try_routine', title: 'Try it an assembly routine',
    description: 'Try it a routine of a processor\'s assembly program (an Arduino\'s .asm, a PIC24\'s .s / .asm) with its input registers, or a C function of an Arduino\'s sketch (.ino, .c, .cpp) with its arguments, as the code editor\'s Try it: called on the emulated CPU until it returns; its result or registers and flags, the memory or globals and the pins it changed, its cycles.',
    inputSchema: { type: 'object', properties: {
      project: PROJECT, file: STR('The assembly or C file (its node\'s folder\'s).'), routine: STR('Its label, or the C function\'s name.'),
      arguments: { type: 'array', items: { type: 'number' }, description: 'A C function\'s arguments.' },
      registers: { type: 'object', description: 'Its input registers: { r24: 200 } (an AVR\'s r0..r31), { W0: 5 } (a PIC24\'s W0..W14).' },
      max_cycles: { type: 'integer', description: `The most cycles it runs (default ${TRY_CYCLES}).` },
    }, required: ['project', 'file', 'routine'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, file, routine, registers = {}, arguments: args = [], max_cycles: maxCycles = TRY_CYCLES }) {
      if (!Number.isInteger(maxCycles) || maxCycles < 1 || maxCycles > 1e8) throw toolError('max_cycles: from 1 to 100000000');
      if (!registers || typeof registers !== 'object' || Array.isArray(registers)) throw toolError('registers: { name: value }');
      if (!Array.isArray(args) || !args.every(Number.isFinite)) throw toolError('arguments: a list of numbers');
      const n = await nodeOf(name, file);
      if (/\.(ino|c|cpp|cc|cxx)$/i.test(file)) return tryC(name, n, file, routine, args, maxCycles);
      const source = await projectText(name, file, `no file '${file}' in the project '${name}'`);
      const r = await tryRoutine({ board: n.board, source, file, label: routine, regs: registers, maxCycles });
      if (r.error) throw toolError(r.error);
      const { lines, ...data } = r;
      return { text: lines.join('\n'), data: { project: name, file, node: n.id, ...data } };
    },
  },
];
