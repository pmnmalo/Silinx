// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// gates-fpga's drawing, test bench and stimuli for its project's board, on disk (#9753, core/example-levels.js): the files
// written in the project's folder; the project's new stimuli its caller's to write.
import fs from 'node:fs/promises';
import { gatesForBoard } from '../core/example-levels.js';
import { sameEncoding, textOfBytes } from '../core/file-bytes.js';
import { resolveBoard } from './devices.js';
import { safeJoin, walk, writeAtomic } from './projects.js';

/** The project `pj` in `dir` for its board: gatesForBoard's result and the board's name, its files written (`keep(path)`
 *  first), or null (nothing changed). */
export async function boardGates(dir, pj, { keep = async () => {} } = {}) {
  const r = pj.board ? resolveBoard(pj.board, { part: pj.device?.part }) : null;
  if (!r) return null;
  const texts = {};
  const paths = [...(await walk(dir).catch(() => [])).filter((f) => /\.sch\.json$/i.test(f)), ...(pj.files || []).filter((f) => f.role === 'sim' && f.lang === 'vhdl').map((f) => f.path)];
  for (const f of paths) { try { texts[f] = textOfBytes(await fs.readFile(safeJoin(dir, f))); } catch { /* missing (or outside the project): skipped */ } }
  const g = await gatesForBoard(pj, texts, r);
  if (!g) return null;
  for (const [f, text] of Object.entries(g.files)) {
    await keep(f);
    const was = await fs.readFile(safeJoin(dir, f)).catch(() => null);
    await writeAtomic(safeJoin(dir, f), was ? sameEncoding(text, was).data : text);
  }
  return { ...g, board: r.board.name };
}
