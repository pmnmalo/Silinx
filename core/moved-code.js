// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller's drawing moved (#7803: Move to ▸, a row dragged, Move to Library, the MCP's move_module): its code
// (its generatedFile, the C, C++ or MicroPython made from it in its node) does not move with it; the old one is removed
// and the drawing's own made where it is now (an FPGA's, the bench's or the Library's HDL, another microcontroller's
// code: core/drawing-sync.js adoptDrawing). Isomorphic module (browser + Node).
import { adoptDrawing } from './drawing-sync.js';
import { isCodeFile } from './drawing-code.js';

// a microcontroller's drawing's code (its generatedFile, a .c, .cpp or .py), or null: made from it, not moved with it
export async function codeOf(P, name, drawing) {
  try { const g = drawing ? JSON.parse(await P.readFile(name, drawing))?.generatedFile : null; return g && isCodeFile(g) ? g : null; } catch { return null; }
}

// the drawing at `at`, moved out of a microcontroller (#7803): its old code `code` removed, its own made where it is now
// (an FPGA's or the bench's HDL, another microcontroller's code, the Library's HDL), what was made said
export async function codeAgain(P, name, at, code) {
  const { generatedFile, ...d } = JSON.parse(await P.readFile(name, at));
  if (generatedFile === code) await P.writeFile(name, at, JSON.stringify(d, null, 2));
  if ((await P.fileTree(name)).includes(code)) await P.deleteFile(name, code);
  const r = await adoptDrawing(P, name, at);
  return [`${code} removed`, ...(r?.messages ?? [])];
}

