// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A chip's switches in Try it's engine (#9237, core/circuit-model-switches.js; core/circuit-sim.js): each contact closed
// ('1'), open ('0') or unknown ('X') from its controls' levels, and what an unknown one makes of the nodes it is between.
// Isomorphic module.
import { readInput } from './circuit-parts.js';

/** A switch's state: closed while the chip is powered and every control [net, level] is at its level. */
export function switchState(on, family, powered, level) {
  const at = on.map(([net, v]) => { const r = readInput(family, level(net)); return r === 'X' ? 'X' : r === v ? '1' : '0'; });
  return !powered || at.includes('0') ? '0' : at.includes('X') ? 'X' : '1';
}

/** The nodes ({ level, strong }) between unknown switches: a side nothing drives strongly is X once the other's level
 *  differs (a strongly driven one keeps its own: a floating select takes no supply away). `gates`: contact → { value }. */
export function spreadUnknown(node, nodeOf, gates) {
  for (let more = gates.size > 0; more;) {
    more = false;
    for (const [c, g] of gates) {
      if (g.value !== 'X') continue;
      const a = node[nodeOf[c.a]], b = node[nodeOf[c.b]];
      if (a.level !== b.level) for (const r of [a, b]) if (!r.strong && r.level !== 'X') { r.level = 'X'; more = true; }
    }
  }
}
