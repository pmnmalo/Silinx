#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The FPGA boards' I/O points (#8931): where each board's drawing has the connection point of each of its I/O (an LED's,
// a switch's, a button's, a digit's anode, its display's segment lines, its clocks, its connectors' pins: Show inside's,
// core/board-chip-wiring.js chipPoints, by the Board Emulator's places, web/js/emulator-*.js), written into
// core/circuit-boards.js (its BOARD_IO, each board's points coded, ioCode), by which its board parts' I/O pins are placed
// in Node and in the page (ioPins) with no module more at start-up (#5093). The drawings are the page's modules: read
// here when a drawing or a point changes; test/board-io-pins.test.js checks the table is theirs.
//
//   node scripts/board-io-points.mjs          (writes core/circuit-boards.js's BOARD_IO)
import fs from 'node:fs';
import './web-import-hooks.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const FILE = new URL('core/circuit-boards.js', ROOT);

// (each board's drawing's module and its places' export, as web/js/circuit-draw-board.js loads them)
function artModules() {
  const src = fs.readFileSync(new URL('web/js/circuit-draw-board.js', ROOT), 'utf8'), out = {};
  for (const [, id, file, places] of src.matchAll(/'?([\w-]+)'?: \(\) => import\('\.\/(emulator-[\w-]+\.js)'\)\.then\(\(m\) => \[m\.\w+, m\.(\w+)\]\)/g)) out[id] = [file, places];
  for (const [, id, places] of src.matchAll(/\b(\w+): \[\w+Art, (\w+Places)\]/g)) out[id] = [`emulator-${id}.js`, places];
  return out;
}

/** Each FPGA board's I/O points: { art id: { 'res k': [x, y] } } (a connector's pins not: they are its part's pins), in
 *  its drawing's coordinates, to half a pixel (BOARD_IO's code). */
export async function ioPointsTable() {
  const { BOARD_CHIP, boardIo, chipPoints } = await import('../core/board-chip-wiring.js');
  const { BOARD_PARTS } = await import('../core/circuit-boards.js');
  const { BOARDS } = await import('../core/boards.js');
  const mods = artModules(), out = {};
  for (const id of Object.keys(BOARD_CHIP).sort()) {
    const d = BOARD_PARTS.find((x) => (x.art ?? x.board) === id && x.board === id) ?? BOARD_PARTS.find((x) => (x.art ?? x.board) === id);
    if (!mods[id]) throw new Error(`${id}: its drawing's module not found in web/js/circuit-draw-board.js`);
    const m = await import(new URL(`web/js/${mods[id][0]}`, ROOT).href);
    const places = m[mods[id][1]](BOARDS.find((b) => b.id === d.board));
    const io = boardIo(d).filter((x) => !x.header), at = chipPoints(d, io, places), row = {};
    for (const x of io) {
      const p = at[`${x.res} ${x.k}`];
      if (p) row[`${x.res} ${x.k}`] = [Math.round(p.x * 2) / 2, Math.round(p.y * 2) / 2];
    }
    out[id] = row;
  }
  return out;
}

const BEGIN = '// board-io-points: begin (written by node scripts/board-io-points.mjs, not by hand)\n', END = '// board-io-points: end\n';

/** core/circuit-boards.js's text `src` with the table `t` as its BOARD_IO (each board's points coded, ioCode). */
export async function withTable(src, t) {
  const { ioCode } = await import('../core/circuit-boards.js');
  const lines = Object.entries(t).map(([id, row]) => `  ${/^[a-z]\w*$/.test(id) ? id : `'${id}'`}: '${ioCode(row)}',`);
  const a = src.indexOf(BEGIN), b = src.indexOf(END);
  if (a < 0 || b < a) throw new Error('core/circuit-boards.js: no board-io-points region');
  return `${src.slice(0, a)}${BEGIN}export const BOARD_IO = {\n${lines.join('\n')}\n};\n${src.slice(b)}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const t = await ioPointsTable();
  fs.writeFileSync(FILE, await withTable(fs.readFileSync(FILE, 'utf8'), t));
  console.log(`core/circuit-boards.js BOARD_IO: ${Object.keys(t).length} boards, ${Object.values(t).reduce((a, r) => a + Object.keys(r).length, 0)} points`);
}
