// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Write PYNQ Overlay (#9247): a Zynq device's PL and its register map as an overlay of PYNQ, four files in its build
// folder's pynq/: its bitstream, only one built from the sources of now, and what core/pynq-files.js writes beside it. The local
// server's (server/pynq-overlay.js, the interface's and the MCP's) and the browser edition's (web/js/api-local-pynq.js).
// Isomorphic module (browser + Node).
import { benchFileOf } from './bench-doc.js';
import { withBenchDevices } from './bench-shape.js';
import { resolveBoard } from './devices.js';
import { projectBenchModel } from './project-bench-model.js';
import { pynqDriver, pynqHwh, pynqInstance, pynqNotebook } from './pynq-files.js';
import { checkRegmap, readRegmap } from './regmap.js';
import { bitWords } from './zynq-ps-boot-pl.js';
import { bootBitstream } from './zynq-ps-boot.js';
import { nodePs } from './zynq-ps-clocks.js';
import { psMapProblems } from './zynq-ps-map.js';
import { psOfBoard, zynqBoardsSaid } from './zynq-ps.js';

export const PYNQ_NAME = 'Write PYNQ Overlay';
/** Where a node's overlay is written, in its project. */
const pynqDir = (node) => `build/nodes/${node.id}/pynq`;

/** The Zynq device the overlay is of: { node } or { error }: the one of the project `pj` (its paths `files`, its bench's text
 *  `bench`), or the device `id` of a bench of several. */
export function pynqNode(name, pj, files, bench, id = null) {
  const at = benchFileOf(files);
  const r = projectBenchModel(withBenchDevices(pj, at ? bench : null), { files, texts: at ? { [at]: bench ?? '' } : {} });
  if (r.error) return { error: `${r.system}: ${r.error}` };
  const zynq = (r.model?.nodes ?? []).filter((n) => psOfBoard(n.board, n.variant));
  if (!zynq.length) return { error: `the project '${name}' has no Zynq board on its bench (${zynqBoardsSaid()}): PYNQ is a Zynq board's` };
  if (id) { const node = zynq.find((n) => n.id === id); return node ? { node } : { error: `node: no Zynq device '${id}' on the bench (its Zynq devices: ${zynq.map((n) => n.id).join(', ')})` }; }
  return zynq.length === 1 ? { node: zynq[0] } : { error: `node: the bench has ${zynq.length} Zynq devices (${zynq.map((n) => n.id).join(', ')}): say which` };
}

/**
 * The overlay of `node`: { name (its map's), dir, files: [{ name, data }], lines (said once written) }, or { error }. `files` the project's
 * paths, `text(path)` a file's text, `entry` the device's in its build plan (core/zynq-ps-boot.js bootBitstream's),
 * `read(path)` a build's file's bytes.
 */
export async function pynqOverlay(node, { files, text, entry, read }) {
  const no = (why) => ({ error: `${node.id}: no PYNQ overlay: ${why}` });
  if (!node.psMap) return no('it has no PS register map (its properties\' PS register map, an AXI4-Lite one): the overlay\'s Python reads and writes its registers');
  const missing = psMapProblems(node, files);
  if (missing.length) return no(missing.map((x) => x.slice(node.id.length + 2)).join('; '));
  const { regmap: m, error } = readRegmap(await text(node.psMap));
  const wrong = error ? [error] : m.bus !== 'axi' ? [`it is on ${m.bus.toUpperCase()}, not AXI4-Lite`] : checkRegmap(m).filter((x) => x.severity === 'error').map((x) => x.message);
  if (wrong.length) return no(`${node.psMap}: ${wrong.join('; ')}`);
  const { bit, why } = await bootBitstream(node, entry, read, `run Generate Programming File, then ${PYNQ_NAME}`);
  // (read as the boot image's is: whole, not encrypted, this device's)
  const bad = why ?? bitWords(bit.bytes, bit.device).error;
  if (bad) return no(bad);
  const clock = { fclkHz: nodePs(node).fclk0Hz }, dir = pynqDir(node), board = resolveBoard(node.board, { variant: node.variant })?.board.name ?? node.board;
  const out = [[`${m.name}.bit`, bit.bytes], [`${m.name}.hwh`, pynqHwh(m, clock)], [`${m.name}_pynq.py`, pynqDriver(m, clock)], [`${m.name}.ipynb`, pynqNotebook(m, { board })]];
  const also = [node.psFn && `its program's function in the PL (${node.psFn})`, node.psEmio && Object.keys(node.psEmio).length && 'its GPIO\'s EMIO lines', m.irq && `its register map's interrupt (${m.irq})`].filter(Boolean);
  return { name: m.name, dir, files: out.map(([name, data]) => ({ name, data })), lines: [
    `${node.id}: its PYNQ overlay in ${dir}/: ${out.map(([name]) => name).join(', ')}; the registers of ${node.psMap} are overlay.${pynqInstance(m)}.`,
    `${node.id}: copy the four files into one folder of the board's Jupyter and open ${m.name}.ipynb (not proved on a board yet).`,
    ...(also.length ? [`${node.id}: ${also.join(', ').replace(/, (?=[^,]*$)/, ' and ')}: in the bitstream, not described to PYNQ.`] : [])] };
}
