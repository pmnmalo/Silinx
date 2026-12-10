// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project with no device on its bench given a board by set_design_properties (#7925 A3, Change Mode's plans gone): its
// board's part placed on its bench (core/project-bench.js benchWithBoard), the bench's change then its plan's
// (core/bench-shape.js benchChange, as edit_circuit's): its folder and its constraints file named on its part, no file
// moved, no top module; its lines those edit_circuit says.
import * as P from './projects.js';
import { toolError, readProject, boardDevice } from './mcp-util.js';
import { BENCH_PATH } from '../core/system-doc.js';
import { benchWithBoard } from '../core/project-bench.js';
import { benchChange, benchChangeText } from '../core/bench-shape.js';

const EMPTY_BENCH = '{"parts":[],"wires":[]}';

/** The project `name`'s bench given the board `board` (its variant `variant`): { text, data } (set_design_properties'). */
export async function boardOnBench(name, board, variant) {
  if (!board || board === 'none') throw toolError(`the project '${name}' has no device on its bench: give its board (or place it on its bench, edit_circuit)`);
  const { board: id, device } = await boardDevice(board, variant);
  const pj = await readProject(name), before = await P.readFile(name, BENCH_PATH).catch(() => EMPTY_BENCH);
  const after = benchWithBoard(before, id, device);
  if (!after) throw toolError(`${BENCH_PATH}: the ${id} cannot be placed on the bench of '${name}'`);
  const files = (await P.fileTree(name)).filter((f) => !/^build\//.test(f));
  const r = benchChange(pj, before, after, { files });
  if (r?.plan?.error) throw toolError(r.plan.error);
  await P.writeFile(name, BENCH_PATH, r?.plan?.write?.text ?? after);
  const placed = r?.devices?.[0] ?? null;
  return { text: r ? benchChangeText(name, r) : `${name}: on its bench now: ${id}.`, data: { project: name, board: id, device: placed?.label ?? null } };
}
