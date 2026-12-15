// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The FPGA boards' drawings on the bench, for the tests (#8540: the Board Emulator's DOM layouts gone): the bench's registry
// (web/js/circuit-draw-board.js FPGA and LAZY, read as text: the page's), each drawing's module and its art and places
// functions; every FPGA board of the device database with the drawing it is drawn with (its part's `art`: a board with
// a VGA module drawn as its base board, core/circuit-boards.js VGA_BOARDS).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BOARD_PARTS } from '../core/circuit-boards.js';

const JS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'js');
const SRC = fs.readFileSync(path.join(JS, 'circuit-draw-board.js'), 'utf8');
const STATIC = Object.fromEntries([...SRC.matchAll(/^import \{ (\w+Art), (\w+Places) \} from '\.\/(emulator-[\w-]+\.js)';$/gm)].map((m) => [m[1], [m[3], m[1], m[2]]]));

/** The bench's registry: { art id: [module file, art function, places function] }. */
export const DRAWINGS = {
  ...Object.fromEntries([...SRC.match(/^const FPGA = \{([^}]*)\};$/m)[1].matchAll(/'?([\w-]+)'?: \[(\w+), \w+\]/g)].map((m) => [m[1], STATIC[m[2]]])),
  ...Object.fromEntries([...SRC.match(/^const LAZY = \{([\s\S]*?) \};$/m)[1].matchAll(/'?([\w-]+)'?: \(\) => import\('\.\/(emulator-[\w-]+\.js)'\)\.then\(\(m\) => \[m\.(\w+), m\.(\w+)\]\)/g)].map((m) => [m[1], [m[2], m[3], m[4]]])),
};
/** Each FPGA board's part's drawing: { board id: art id } (core/circuit-boards.js BOARD_PARTS's FPGA kits'). */
export const ART_OF = Object.fromEntries(BOARD_PARTS.filter((p) => p.type?.startsWith('fpga-') && p.board).map((p) => [p.board, p.art ?? p.board]));
/** A board's drawing's functions, imported: { art(board), places(board) }. */
export async function drawingOf(id) {
  const [file, art, places] = DRAWINGS[ART_OF[id] ?? id];
  const m = await import(pathToFileURL(path.join(JS, file)).href);
  return { art: m[art], places: m[places] };
}
