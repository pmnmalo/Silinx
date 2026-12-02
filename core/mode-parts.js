// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's mode lets its circuits hold (#6590, the bench-only design's phase 3, step 2; Pedro: the modes are
// mainly what the user is able to see and use): a Circuit project's circuits no board, no shield and no instrument (their
// parts and wires alone); a Board project's one board (its shields and the parts around it), no instrument; a System
// project's several boards, the instruments (a Terminal, an MQTT broker) and the cables between them. Going up is always
// possible; going down is refused, and said, while the project holds what the lower mode hides (nothing is deleted).
// The Circuit editor's Parts panel offers what its mode allows, the MCP's edit_circuit refuses the rest with the same
// words, and Change Mode refuses going down (core/mode-change.js). In any mode, the boards, shields and instruments go on
// the project's bench alone, never in a circuit inside a device (an FPGA design's module, #6809). Isomorphic module.
import { partDef } from './circuit-parts.js';
import { INSTRUMENT_PARTS, BENCH_PATH } from './system-doc.js';

const MODE_NAMES = { circuit: 'Circuit', board: 'Board', system: 'System' };
const kindOf = (type) => partDef(type)?.kind ?? null;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// the parts that go on a project's bench alone (#6809): a board, a shield on a board, an instrument (a System's node)
// (a device's own chip, #6840, as a board)
const BENCH_ONLY = ['board', 'chip', 'node', 'shield'];
const benchOnlyText = (path) => `only the project's bench (${BENCH_PATH}) holds boards, shields and instruments, not another circuit (${String(path).split('/').pop()})`;

/** Why a part of `type` cannot be placed on a circuit `m` (its model: its parts) of a project in the mode `mode`
 *  (core/project-mode.js modeOf's), or null. `path`: the circuit's (#6809: its bench's alone holds a board), unknown when
 *  null. */
export function partModeRefusal(mode, type, m = null, path = null) {
  const k = kindOf(type), title = partDef(type)?.title ?? type;
  if (mode === 'circuit' && BENCH_ONLY.includes(k)) return `${title}: a Circuit project's circuits hold no board, shield nor instrument (a Board or a System project's do: Project Properties' Project Mode)`;
  if (path != null && path !== BENCH_PATH && BENCH_ONLY.includes(k)) return `${title}: ${benchOnlyText(path)}`;
  if (mode === 'board' && k === 'node') return `${title}: a Board project has no instrument (a System project's bench has: Project Properties' Project Mode)`;
  if (mode === 'board' && ['board', 'chip'].includes(k) && (m?.parts ?? []).some((p) => ['board', 'chip'].includes(kindOf(p.type)))) return `${title}: a Board project holds one board (a System project's bench holds several: Project Properties' Project Mode)`;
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

/** The Check's warnings of a circuit `m` at `path` other than the bench holding a board, a shield or an instrument (a
 *  project of before, a file loaded as it is: kept, said, #6809): [{ severity, message, ref }]. */
export function benchOnlyWarnings(m, path) {
  if (path == null || path === BENCH_PATH) return [];
  return (m?.parts ?? []).filter((p) => BENCH_ONLY.includes(kindOf(p.type)))
    .map((p) => ({ severity: 'warning', message: `${p.id} (${partDef(p.type)?.title ?? p.type}): ${benchOnlyText(path)}`, ref: { kind: 'part', id: p.id } }));
}
