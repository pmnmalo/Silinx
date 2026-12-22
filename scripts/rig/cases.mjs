// The test rig's cases (#1830): each board of the rig with the examples it runs: a processor board's own examples (its
// board's, core/examples.js), an FPGA board's every FPGA example, made for that board. Pure functions.
import { EXAMPLE_ORDER, PROCESSOR_EXAMPLES, exampleBoardOf } from '../../core/examples.js';
import { mcuBoard } from '../../core/bench-doc.js';

/** The examples that run on the board `id`: [] for a processor board with none of its own. */
export function examplesOf(id) {
  const b = mcuBoard(id);
  if (!b) return EXAMPLE_ORDER;
  const all = PROCESSOR_EXAMPLES[b.type ?? b.arch] ?? [];   // (its Board Type's: a Pico 2's the Pico's)
  // (a type whose boards have each its examples: this board's; else its type's)
  return all.some(exampleBoardOf) ? all.filter((n) => exampleBoardOf(n) === id) : all;
}

/** The cases [{ example, board }] of the rig, of `boards` (their names on it) and `examples` alone when given; throws on a
 *  name that is none. */
export function rigCases(rig, { boards = null, examples = null } = {}) {
  for (const id of boards ?? []) if (!rig.boards.some((b) => b.id === id)) throw new Error(`no board '${id}' on the rig (${rig.boards.map((b) => b.id).join(', ')})`);
  const all = rig.boards.filter((b) => !boards || boards.includes(b.id)).flatMap((board) => examplesOf(board.board).map((example) => ({ example, board })));
  for (const x of examples ?? []) if (!all.some((c) => c.example === x)) throw new Error(`no example '${x}' for the boards chosen`);
  return examples ? all.filter((c) => examples.includes(c.example)) : all;
}
