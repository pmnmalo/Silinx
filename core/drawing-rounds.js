// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The rounds in which a project's drawings with no HDL file are made in memory (#8219): a circuit of circuits, or a
// schematic of schematics, is made once the one it holds is, a round each level. One rule for the server's
// (core/drawn-sources.js) and the page's (web/js/app.js compileProject), to any depth (#9695). Isomorphic module.

/**
 * The rule of when the rounds of `count` drawings end: a function given each round's HDL (`texts`: the drawings' made in
 * it), true when another round is worth it. The rounds go on while one makes what none before it made: the same again
 * (nothing new, or a cycle's coming back) ends them, and none goes past a round a drawing and one more, the deepest
 * chain's.
 */
export function drawingRounds(count) {
  const seen = new Set([JSON.stringify([])]);   // (nothing made: what there was before the first)
  let round = 0;
  return (texts) => {
    const key = JSON.stringify(texts);
    if (seen.has(key) || ++round > count) return false;
    seen.add(key);
    return true;
  };
}
