// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's mode lets its circuits hold (#6590, the bench-only design's phase 3, step 2; Pedro: the modes are
// mainly what the user is able to see and use): a Circuit project's circuits no board, no shield and no instrument (their
// parts and wires alone); a Board project's one board (its shields and the parts around it), no instrument; a System
// project's several boards, the instruments (a Terminal, an MQTT broker) and the cables between them. Going up is always
// possible; going down is refused, and said, while the project holds what the lower mode hides (nothing is deleted).
// The Circuit editor's Parts panel offers what its mode allows, the MCP's edit_circuit refuses the rest with the same
// words, and Change Mode refuses going down (core/mode-change.js). Isomorphic module.
import { partDef } from './circuit-parts.js';
import { INSTRUMENT_PARTS } from './system-doc.js';

const MODE_NAMES = { circuit: 'Circuit', board: 'Board', system: 'System' };
const kindOf = (type) => partDef(type)?.kind ?? null;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Why a part of `type` cannot be placed on a circuit `m` (its model: its parts) of a project in the mode `mode`
 *  (core/project-mode.js modeOf's), or null. */
export function partModeRefusal(mode, type, m = null) {
  const k = kindOf(type), title = partDef(type)?.title ?? type;
  if (mode === 'circuit' && ['board', 'node', 'shield'].includes(k)) return `${title}: a Circuit project's circuits hold no board, shield nor instrument (a Board or a System project's do: Design Properties' Project Mode)`;
  if (mode === 'board' && k === 'node') return `${title}: a Board project has no instrument (a System project's bench has: Design Properties' Project Mode)`;
  if (mode === 'board' && k === 'board' && (m?.parts ?? []).some((p) => kindOf(p.type) === 'board')) return `${title}: a Board project holds one board (a System project's bench holds several: Design Properties' Project Mode)`;
  return null;
}

/** Why the project `name`, its System `sys` ({ nodes, links }) and its bench's `cables`, cannot go down to the mode `to`
 *  (board or circuit), or null: what it holds that the lower mode hides, each said. */
export function downRefusal(name, to, sys, cables = []) {
  const nodes = sys?.nodes ?? [];
  const boards = nodes.filter((n) => n.board), instruments = nodes.filter((n) => n.kind in INSTRUMENT_PARTS);
  const links = [...cables, ...(sys?.links ?? []).filter((l) => !cables.some((c) => c.id === l.id))];
  const held = to === 'circuit'
    ? [boards.length && `${plural(boards.length, 'board')} (${boards.map((n) => n.id).join(', ')})`]
    : [boards.length > 1 && `${plural(boards.length, 'board')} (${boards.map((n) => n.id).join(', ')}): a Board project holds one`,
      instruments.length && `${plural(instruments.length, 'instrument')} (${instruments.map((n) => n.id).join(', ')})`,
      links.length && `${plural(links.length, 'link')} (${links.map((l) => l.id).join(', ')})`];
  const what = held.filter(Boolean), many = what.length > 1 || /^([2-9]|\d\d)/.test(what[0] ?? '');
  return what.length ? `the project '${name}' cannot go down to ${MODE_NAMES[to]}: it holds ${what.join(', ')}, which a ${MODE_NAMES[to]} project has not; take ${many ? 'them' : 'it'} off its bench first (nothing is changed)` : null;
}
