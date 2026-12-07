// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's circuits may hold. Since #6906 (no project modes: a project is what its bench holds, core/bench-shape.js)
// no mode refuses a part: a device placed on the bench makes the project a single device, a second one multi-device (in
// the development build alone, #5202: a release refuses it). The boards, shields and instruments go on the project's bench
// and its circuits (#7716: the bench's sub-circuits, at the root, its src/, the Library), never in a device's circuit (an
// FPGA design's module, #6809). (Before, #6590: a Circuit project's circuits
// no board, a single device project's one board and no instrument.) Change Mode's going down is refused while the project holds
// what the lower shape has not (downRefusal, core/mode-change.js). Isomorphic module.
import { partDef, partDefOf } from './circuit-parts.js';
import { INSTRUMENT_PARTS, BENCH_PATH } from './system-doc.js';
import { systemsOn, SYSTEMS_OFF } from './build-channel.js';
import { PROJECT_TERM, START_PHRASE } from './project-mode.js';
import { isSystemProject } from './project-kind.js';
import { deviceDir } from './import-source.js';

const kindOf = (type) => partDef(type)?.kind ?? null;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// the parts that go on a project's bench alone (#6809): a board, a shield on a board, an instrument (a System's node)
// (a device's own chip, #6840, as a board)
const BENCH_ONLY = ['board', 'chip', 'node', 'shield'];
// (a device: a board, a chip, an instrument)
const DEVICES = ['board', 'chip', 'node'];
const benchOnlyText = (path) => `only the project's bench (${BENCH_PATH}) and its circuits hold boards, shields and instruments, not a device's circuit (${String(path).split('/').pop()})`;
// a path's first folder, the root's own (src, sim, lib…) none
const deviceFolder = (path) => { const s = String(path ?? '').split('/'); return s.length > 1 && !/^(src|sim|constraints|lib|labs|build)$/i.test(s[0]) ? s[0] : null; };

/** Whether a circuit at `path` is the bench's or one of its circuits, which may hold devices (#7716): the bench, a circuit at
 *  the root, in its src/ or in the Library; not one in a device's folder (its module's). `pj` the project's description,
 *  when known: a project of before at the root (its device's sources in src/, no device folder) the bench alone. */
export function benchPlace(path, pj = null) {
  if (path === BENCH_PATH) return true;
  if (deviceFolder(path)) return false;
  return !pj || isSystemProject(pj) || !!deviceDir(pj) || !pj.board;
}

/** Why a part of `type` cannot be placed on a circuit `m` (its model: its parts) of a project, or null (#6906: no mode
 *  refuses a part, the bench deciding what the project is, core/bench-shape.js; `mode` kept for its callers, read no
 *  more). `path`: the circuit's (#6809: its bench's alone holds a board), unknown when null. A second device, a
 *  multi-device project's, is refused in a release (#5202): `devices` the project's flattened bench's once the part is
 *  placed (#7716, core/bench-flatten.js benchDeviceCount: its sub-circuits' too), else the circuit's own counted. */
export function partModeRefusal(mode, type, m = null, path = null, { inBench = benchPlace(path), devices = null } = {}) {
  const k = kindOf(type), title = partDef(type)?.title ?? type;
  // (#7716: the bench's circuits too, `inBench` (benchPlace))
  if (path != null && !inBench && BENCH_ONLY.includes(k)) return `${title}: ${benchOnlyText(path)}`;
  if (systemsOn()) return null;
  // (a release's single device, #5202: `devices` the flattened bench's once it is placed, core/bench-flatten.js
  // benchDeviceCount, a circuit holding devices too, #7716; else the circuit's own)
  const more = devices != null ? devices > 1 : (m?.parts ?? []).some((p) => DEVICES.includes(kindOf(p.type)));
  if ((DEVICES.includes(k) && (k === 'node' || more)) || (more && devices != null && /^module:/i.test(String(type)))) return `${title}: a second device makes a multi-device project: ${SYSTEMS_OFF}`;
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
    : [boards.length > 1 && `${plural(boards.length, 'board')} (${boards.map((n) => n.id).join(', ')}): a single device project holds one`,
      instruments.length && `${plural(instruments.length, 'instrument')} (${instruments.map((n) => n.id).join(', ')})`,
      links.length && `${plural(links.length, 'link')} (${links.map((l) => l.id).join(', ')})`];
  const what = held.filter(Boolean), many = what.length > 1 || /^([2-9]|\d\d)/.test(what[0] ?? '');
  return what.length ? `the project '${name}' cannot go down to ${START_PHRASE[to]}: it holds ${what.join(', ')}, which a ${PROJECT_TERM[to]} has not; take ${many ? 'them' : 'it'} off its bench first (nothing is changed)` : null;
}

/** The Check's warnings of a circuit `m` at `path` other than the bench holding a board, a shield or an instrument (a
 *  project of before, a file loaded as it is: kept, said, #6809): [{ severity, message, ref }]. */
export function benchOnlyWarnings(m, path, inBench = benchPlace(path)) {
  if (path == null || inBench) return [];
  return (m?.parts ?? []).filter((p) => BENCH_ONLY.includes(kindOf(p.type)))
    .map((p) => ({ severity: 'warning', message: `${p.id} (${partDefOf(p)?.title ?? p.type}): ${benchOnlyText(path)}`, ref: { kind: 'part', id: p.id } }));
}
