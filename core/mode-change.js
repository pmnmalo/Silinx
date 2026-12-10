// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's mode changed (roadmap #5753, its phase 2 #5755: core/project-mode.js), the plan of it, one for Project ▸
// Change Mode… and the MCP's set_design_properties mode. Going up loses nothing: Circuit → Board gives it a board (or a device), as Design
// Properties' board does; Board → System makes its board the System's first node: its files moved into the node's folder
// (a System builds each node from its own folder, #5488), its bench (bench.circ.json, the System's, #6590) made
// with its board's part on it, labelled with the node's id and carrying its settings (top module, constraints…); no
// System document written (#6714), but for a board with no bench part yet (its System document then, as before). Circuit
// → System is refused: a bench holds boards, not a Circuit project's drawings (Board first). Going down is allowed with a warning that says what is lost, each item: System
// → Board keeps one FPGA node (its board, top module, constraints) and the others, the links and the System document leave
// the project; Board → Circuit drops the board, the constraints file and the HDL and C sources no drawing makes. Nothing
// is deleted: what leaves the project stays on the disk. Isomorphic module (browser + Node).
import { MODES, PROJECT_TERM, START_PHRASE, modeById, modeOf, modeOn } from './project-mode.js';
import { profileOf, withProfile } from './project-profile.js';
import { asDesignProject, asFpgaProject, ownSources } from './project-kind.js';
import { renameEntries } from './project-entries.js';
import { projectSystem } from './project-system.js';
import { isSystemFile, writeSystem, newSystem } from './system-doc.js';
import { migrateToBench } from './bench-migrate.js';
import { relInNode, baseLang, LANG_NAMES } from './system-layout.js';
import { withLanguage, vhdlStandard, languageOf, languageName } from './preferred-language.js';
import { resolveBoard } from './devices.js';
import { VIEW_RE } from './view-hdl.js';
import { SYSTEMS_OFF } from './build-channel.js';
import { mcuBoard, writeSystem as systemText, systemFileText } from './system-doc.js';
import { SHIELD_ID, shieldable } from './processor-shield.js';
import { downRefusal } from './mode-parts.js';
import { benchWithBoard, benchWithoutBoards, benchIntoSystem } from './project-bench.js';
import { BENCH_PATH } from './system-doc.js';
import { deviceDir } from './import-source.js';
import { singleDeviceLayout, emptyDeviceFolder } from './device-folder.js';

const RANK = Object.fromEntries(MODES.map((m, i) => [m.id, i]));
/** Whether going from the mode `from` to `to` goes down (a warning: something is lost). */
export const goesDown = (from, to) => RANK[to] < RANK[from];

// the files and folders at a project's root that stay there when its node gets a folder: its silinx.json, its builds, its
// hidden folders (git's, Silinx's), its labs (a System's are at its root: core/system-layout.js sourcePlace), its read-me,
// licence and git files, its System documents, its bench (bench.circ.json at the root, format 4's, #7426; bench/ of format
// 3, #6834: the System's then), its Library (lib/, #7426)
const STAYS = /^(silinx\.json|build|labs|bench|bench\.circ\.json|lib|\..*|readme(\..*)?|licen[sc]e(\..*)?|notice(\..*)?)$/i;

/** The moves that put a project's files in the node `id`'s folder: one per entry of its root that holds a file of the
 *  project's (`owned`: its sources, its constraints, its drawings and wave configurations; a folder moved whole),
 *  [{ from, to }]; its folder's own name never moved into itself, a folder of no file of the project's (another node's
 *  left there) not moved. `files`: its paths (its file tree). */
export function nodeMoves(files, id, owned = files) {
  const mine = new Set(owned.map(f => String(f).split('/')[0]));
  const roots = [...new Set(files.map(f => String(f).split('/')[0]))].sort();
  return roots.filter(r => mine.has(r) && !STAYS.test(r) && !isSystemFile(r) && r.toLowerCase() !== id.toLowerCase()).map(r => ({ from: r, to: `${id}/${r}` }));
}

// the files of the project's own: its list's, its constraints, its drawings, its wave configurations, its Zynq PS's
// program's folder (ps/, #6265: its C, headers, assembly and linker script, none in the list)
const psFolderOf = pj => (pj.ps ? String(pj.ps).split('/')[0] : null);
export const ownedOf = (pj, files) => [...(pj.files || []).map(f => f.path), ...(pj.constraints ? [pj.constraints] : []),
  ...files.filter(f => VIEW_RE.test(f) || /\.wcfg$/i.test(f) || (psFolderOf(pj) && f.startsWith(`${psFolderOf(pj)}/`)))];

/** A path after `moves`. */
export const moved = (p, moves) => {
  for (const m of moves) if (p === m.from || p.startsWith(`${m.from}/`)) return m.to + p.slice(m.from.length);
  return p;
};

/** A drawing's text with its HDL file's path (`generatedFile`) after `moves`, or null when it has none to change. Every
 *  drawing (VIEW_RE) is given; a text that does not read is left as it is. */
export function relinked(path, text, moves) {
  if (!VIEW_RE.test(path)) return null;
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  const g = d?.generatedFile;
  if (typeof g !== 'string' || moved(g, moves) === g) return null;
  d.generatedFile = moved(g, moves);
  return JSON.stringify(d, null, /\.(asm|tt|bool|fsm|regs)\.json$/i.test(path) ? 2 : 1);
}

// a free name for a new System document at the root: <name>.sys.json, else <name>_2.sys.json…
function systemPath(name, files) {
  const taken = new Set(files.map(f => f.toLowerCase()));
  for (let i = 1; ; i++) { const p = `${name}${i > 1 ? `_${i}` : ''}.sys.json`; if (!taken.has(p.toLowerCase())) return p; }
}

// up to System: the project's board the first node of its System, its files in the node's folder; its System made its
// bench (core/bench-migrate.js, as an old project's document is when it opens, #6714), else (a board with no bench part)
// its System document
function toSystem(pj, files, texts = {}) {
  // (a single device's files in its device's folder already, #7013, #7301: that folder the node's, its id; never its folder
  // in the node's, fpga/basys2/src; what is outside it, a Zynq's ps/ at the root, moved in)
  const folder = deviceDir(pj);
  // (its node read with its bench as the plan has it, #7892: a circuit's given its board the step before)
  const node = { ...projectSystem(pj, { files, texts }).model.nodes[0], ...(folder ? { id: folder } : {}) };
  const id = node.id, moves = nodeMoves(files, id, ownedOf(pj, files));
  const first = { ...node, constraints: node.constraints ? moved(node.constraints, moves) : null, ...(node.ps ? { ps: moved(node.ps, moves) } : {}) };
  for (const k of ['pins', 'device']) delete first[k];
  const path = systemPath(pj.name, files);
  const doc = writeSystem({ ...newSystem(pj.name), nodes: [first] });
  const bench = migrateToBench([path], { [path]: doc });
  // (a single device project's bench, #6834: its board's part the node's, its other parts kept)
  const own = !bench.error && texts[BENCH_PATH] != null && bench.writes[0].path === BENCH_PATH;
  const write = bench.error ? { path, text: doc } : own ? { path: BENCH_PATH, text: benchIntoSystem(texts[BENCH_PATH], bench.writes[0].text) } : bench.writes[0];
  let out = structuredClone(pj);
  for (const m of moves) out = renameEntries(out, m.from, m.to);
  out = { ...withProfile(out, profileOf(pj) === 'embedded' ? 'embedded' : 'system'), board: null, constraints: null, top: '' };
  delete out.ps; delete out.psClocks;   // (the node's now, its board part's, #6265)
  const lines = [`its board the System's first node, ${id}${node.board ? ` (${node.board})` : ''}`,
    moves.length ? `its files moved into the node's folder, ${id}/ (${moves.map(m => m.from).join(', ')})` : null,
    bench.error ? `its System document ${path} written, no bench: ${node.board ? `its board ${node.board} has no bench part yet` : 'it has no board yet'}`
      : own ? `its bench ${write.path} the System's, its board on it the node ${id}` : `its bench ${write.path} made, its board on it as the node ${id}`].filter(Boolean);
  return { project: out, moves, write, done: lines, lost: [] };
}

// down from System: the node `keep` (an FPGA node, else a design node) the project's; the others, the links and the System
// document out of it (their files out of its list, on the disk)
function fromSystem(pj, files, texts, keep) {
  const r = projectSystem(pj, { files, texts });
  if (!r.model) return { error: `the project '${pj.name}' has no System document that reads${r.error ? ` (${r.error})` : ''}` };
  const nodes = r.model.nodes;
  const kept = keep ? nodes.find(n => n.id === keep) : nodes.find(n => n.kind === 'fpga') ?? nodes.find(n => n.kind === 'design');
  if (keep && !kept) return { error: `the System has no node '${keep}' (its nodes: ${nodes.map(n => n.id).join(', ') || 'none'})` };
  if (!kept) return { error: `the System of '${pj.name}' has no FPGA nor design node to keep: its nodes are ${nodes.map(n => `${n.id} (${n.kind})`).join(', ') || 'none'}` };
  if (!['fpga', 'design', 'mcu'].includes(kept.kind)) return { error: `${kept.id} is a ${kept.kind} node: only an FPGA, a design or a microcontroller node can be kept` };
  // (a microcontroller kept with its shield, #5898: core/processor-shield.js, its circuit node `shield`)
  // (a System document's shield node: a bench-only project's bench is its file, rewritten below, never a node of it, #6788)
  const shield = kept.kind === 'mcu' && shieldable(kept.board) ? nodes.find(n => n.kind === 'circuit' && n.id === SHIELD_ID && !n.bench) ?? null : null;
  // (a bench-only project's own node, its bench, said as its bench below, #6477)
  const doc = isSystemFile(r.system) ? 'System document' : 'bench';
  const others = nodes.filter(n => n !== kept && n !== shield && !(doc === 'bench' && n.bench));
  const theirs = p => others.some(n => relInNode(p, n.id) != null);
  let out = { ...structuredClone(pj), files: (pj.files || []).filter(f => !theirs(f.path)), top: kept.module || '' };
  delete out.fpga;
  // (an HDL node's language the project's Preferred Language, #6266: a Verilog node a Verilog project; its VHDL standard
  // the project's)
  const said = [], hdl = baseLang(kept, pj.preferredLanguage);
  if (hdl === 'vhdl' || hdl === 'verilog') {
    out = withLanguage(out, hdl === 'verilog' ? 'verilog' : `vhdl-${vhdlStandard(pj)}`);
    if (languageOf(out) !== languageOf(pj)) said.push(`its Preferred Language ${languageName(languageOf(out))}, the node's (${LANG_NAMES[hdl]})`);
  }
  const dropped = (pj.files || []).filter(f => theirs(f.path)).map(f => f.path);
  const lost = [
    ...others.map(n => `the node ${n.id} (${n.kind}${n.board ? `, ${n.board}` : ''}) leaves the project${files.some(f => relInNode(f, n.id) != null) ? `: its folder ${n.id}/ stays on the disk` : ''}`),
    ...(r.model.links.length ? [`its ${r.model.links.length} link${r.model.links.length > 1 ? 's' : ''} (${r.model.links.map(l => l.id).join(', ')})`] : []),
    `its ${doc} ${r.system} (it stays in the folder, out of the flow)`,
    ...(dropped.length ? [`the sources of the other nodes leave the project's list: ${dropped.join(', ')}`] : []),
  ];
  // (a microcontroller kept: a processor board's project, #5756: its System that one node, rewritten; its board named)
  if (kept.kind === 'mcu') {
    const one = { ...r.model, nodes: [{ ...kept, x: 0, y: 0, interfaces: kept.interfaces }, ...(shield ? [{ ...shield, x: 320, y: 0, interfaces: [] }] : [])], links: [] };
    const text = doc === 'bench' ? systemFileText(r.system, one, texts[r.system] ?? '') : systemText(one);
    return { project: { ...out, board: kept.board, top: '' }, kept: kept.id, write: { path: r.system, text },
      lost: lost.map(l => l.replace(/^its (System document|bench) (\S+) \(it stays in the folder, out of the flow\)$/, `its $1 $2 rewritten with the node alone${shield ? ' and its shield' : ''}`)) };
  }
  if (kept.kind === 'design') return { project: { ...asDesignProject(withProfile(out, 'logic')), top: kept.module || '' }, kept: kept.id, lost, done: said };
  const b = kept.board ? resolveBoard(kept.board, { variant: kept.variant }) : null;
  let project = { ...withProfile(out, 'fpga'), board: kept.board ?? null, device: b?.device ?? pj.device, constraints: kept.constraints ?? null };
  // (its Zynq PS's program, #6265: a single device project's in ps/ at its root, so the node's ps/ moved there; its clocks kept;
  // its PS–PL register map a System's only)
  const moves = [], done = [...said];
  if (kept.ps) {
    const from = `${kept.id}/ps`, taken = files.some(f => f.startsWith('ps/'));
    if (relInNode(kept.ps, kept.id) == null || !kept.ps.startsWith(`${from}/`)) lost.push(`its PS program ${kept.ps}, not in ${from}/`);
    else if (taken) lost.push(`its PS program ${kept.ps}: a single device project's is in ps/, which holds other files (${from}/ stays on the disk)`);
    else {
      moves.push({ from, to: 'ps' });
      project = { ...renameEntries(project, from, 'ps'), ps: moved(kept.ps, moves), ...(kept.psClocks ? { psClocks: kept.psClocks } : {}) };
      done.push(`its PS program moved to ps/ (${moved(kept.ps, moves)})${kept.psClocks ? ', its PS clocks kept' : ''}`);
    }
  }
  if (kept.psMap) lost.push(`its PS–PL register map ${kept.psMap} (a System's: it stays on the disk)`);
  return { project, kept: kept.id, lost, moves, done };
}

// down to Circuit from Board: the board, the constraints file, the HDL and C sources of its own out of the project
function toCircuit(pj, generated) {
  const own = new Set(ownSources(pj, generated));
  const tbs = (pj.files || []).filter(f => f.role === 'sim' && /\.(vhdl?|s?v)$/i.test(f.path) && !generated.includes(f.path)).map(f => f.path);
  const project = asDesignProject({ ...pj, files: (pj.files || []).filter(f => !own.has(f.path)) });
  delete project.ps; delete project.psClocks;   // (#6265)
  const lost = [
    ...(pj.board ? [`its board, ${pj.board}`] : []),
    ...(pj.constraints ? [`its constraints file ${pj.constraints} (it stays on the disk)`] : []),
    ...(own.size ? [`its HDL and C sources no drawing makes leave the project (they stay on the disk): ${[...own].join(', ')}`] : []),
    ...(pj.ps ? [`its PS program ${pj.ps} (its ps/ stays on the disk)`] : []),
    // (its HDL test benches stay, #6264: one whose unit under test left with the sources simulates no more until it has another)
    ...(own.size && tbs.length ? [`the unit under test of ${tbs.length > 1 ? 'its HDL test benches' : 'its HDL test bench'} ${tbs.join(', ')}, when it is one of these sources (the test bench stays: give it another, Test Bench Wizard)`] : []),
    'its implementation, emulation and programming',
  ];
  return { project, lost };
}

/**
 * The plan of the project `pj` (its silinx.json) changed to the mode `to`: { project (its silinx.json after), moves
 * ([{ from, to }], the files moved, in order), write ({ path, text }: up to System its bench, or its System document for
 * a board with no bench part; down to a processor board its System rewritten; or null), relink (true: the
 * drawings' HDL paths to follow the moves, `relinked`), down (true: something is lost), lost (what is lost, each said),
 * done (what is done, each said), kept (System → Board: the node kept), board (Circuit → System, #6730: its Board step's
 * project, its constraints file to be written before the moves) } or { error }. `files`: its paths (its file tree);
 * `texts`: its System document's text; `generated`: the paths its drawings generate; `board`, `device`, `ext`: Circuit →
 * Board's board or device (`ext`: its constraints file's extension); `keep`: the node System → Board keeps.
 */
export function modeChange(pj, to, { files = [], texts = {}, generated = [], board = null, device = null, ext = '.ucf', keep = null } = {}) {
  const from = modeOf(pj), m = modeById(to);
  if (!m) return { error: `no mode '${to}' (the modes: ${MODES.map(x => x.id).join(', ')})` };
  if (from === to) return { error: `the project '${pj.name}' is a ${PROJECT_TERM[to]} already` };
  if (!modeOn(to)) return { error: SYSTEMS_OFF };
  if (keep && from !== 'system') return { error: 'keep: the node a System keeps going down; this project has no System' };
  if ((board || device) && !(from === 'circuit' && to !== 'circuit')) return { error: 'a board or a device is given going up from Circuit only' };
  const base = { moves: [], write: null, relink: false, down: goesDown(from, to), lost: [], done: [], kept: null };
  // (a processor board's project, #5756: a System of its one node already; up, its board's name dropped; down to Circuit,
  // refused: a firmware is no drawing; Circuit to a processor board refused: its drawings are an FPGA's)
  const proc = from === 'board' && mcuBoard(pj.board) ? pj.board : null;
  if (proc && to === 'system') return { ...base, project: { ...pj, board: null }, done: [`its board the System's first node, ${processorNode(pj, files, texts) ?? 'its node'} (${proc}), its files in its folder already`] };
  if (proc && to === 'circuit') return { error: `the project '${pj.name}' is a processor board's (${mcuBoard(proc).name}): its firmware is no drawing, so it cannot be a Circuit project` };
  if (mcuBoard(board)) return { error: `${board} is a processor board: a Circuit project's drawings go to an FPGA board (a processor board's project: New Project ▸ Board)` };
  if (to === 'system') {
    // (a System document already in the project, not its own: read before the bench made, its migration would replace
    // it; refused, said, #6730)
    const stray = files.find(isSystemFile);
    if (stray) return { error: `the project '${pj.name}' holds a System document, ${stray}: a multi-device project's System is its bench, made going up; remove ${stray} from the project's folder first` };
    // (a Circuit project's drawings go to an FPGA board, then the board onto the bench, #6730, Pedro's "(a) Board e
    // System": Board then System in one step, its board asked for as Circuit → Board's; `board` the plan's Board step,
    // its constraints file written before the moves into the node's folder)
    if (from === 'circuit') {
      if (!board) return { error: `the project '${pj.name}' is a Circuit project: going up to a multi-device project, its drawings go to an FPGA board first, the System's first node: give its board` };
      const b = modeChange(pj, 'board', { files, texts, generated, board, device, ext });   // (its files then into the System's node's folder: none of a device's, #7316)
      if (b.error) return b;
      const r = toSystem(b.project, [...files, b.project.top ? b.project.constraints : null].filter(Boolean), b.write ? { [BENCH_PATH]: b.write.text } : texts);   // (written from its top's ports)
      // (its files moved once, into the node's folder, said by the System's step: the Board step's same move not said twice,
      // #7925)
      return { ...base, ...r, done: [...b.done.filter(d => !d.startsWith('its files moved into its device\'s folder')), ...r.done], relink: r.moves.length > 0, board: b.project };
    }
    const r = toSystem(pj, files, texts);
    return { ...base, ...r, relink: r.moves.length > 0 };
  }
  if (from === 'system') {
    // (refused while it holds what the lower mode hides, #6590: Pedro's modes, what the user sees and uses)
    const why = systemDownRefusal(pj, to, files, texts);
    if (why) return { error: why };
    const r = fromSystem(pj, files, texts, keep);
    if (r.error) return r;
    if (r.write && to === 'circuit') return { error: `the node ${r.kept} is a microcontroller: its firmware is no drawing, so it cannot be a Circuit project's` };
    if (r.write) return { ...base, project: r.project, kept: r.kept, write: r.write, lost: r.lost, done: [`the node ${r.kept} the project's (${r.project.board})`] };
    if (to === 'board' && modeOf(r.project) === 'circuit') return { error: `the node ${r.kept} is a design node: going down to a circuit keeps it (a single device needs an FPGA node)` };
    if (to === 'circuit' && modeOf(r.project) === 'board') {
      const c = toCircuit(r.project, generated);
      return { ...base, project: c.project, kept: r.kept, lost: [...r.lost, ...c.lost], done: [`the node ${r.kept} the project's`, ...(r.done ?? []).filter(d => /^its Preferred Language /.test(d))] };
    }
    return { ...base, project: r.project, kept: r.kept, lost: r.lost, moves: r.moves ?? [], relink: !!r.moves?.length,
      done: [`the node ${r.kept} the project's${r.project.board ? ` (${r.project.board})` : ''}`, ...(r.done ?? [])] };
  }
  if (to === 'board') {
    let project = asFpgaProject(pj, { board, device, ext });
    // (its board placed on its bench, #6834; a device with no board, its chip: what the project is its bench's, #7925)
    const text = texts[BENCH_PATH] != null && (project.board || project.device) ? benchWithBoard(texts[BENCH_PATH], project.board, project.device) : null;
    let write = text ? { path: BENCH_PATH, text } : null, moves = [], into = null;
    // (a single device's files in its device's folder, as a new project's, #7013, #7316: its drawings and sources moved
    // there, its bench's part named by it, its constraints file to be written there)
    // (the bench as it will be: its board placed above, or placed by the user already, the bench's change, #6906, #7342)
    const benchNow = text ?? texts[BENCH_PATH] ?? null;
    const lay = benchNow ? singleDeviceLayout(project, files, { ...texts, [BENCH_PATH]: benchNow }) : null;
    if (lay) {
      ({ project, moves } = lay);
      write = lay.writes.find(w => w.path === BENCH_PATH) ?? write;
      into = lay.folder;
      if (/^constraints\/[^/]+$/.test(project.constraints ?? '')) project = { ...project, constraints: `${into}/${project.constraints}` };
    } else if (benchNow) {
      // (no file to move yet, an empty circuit's, #7342: its device's folder named all the same, its bench's part named by
      // it, its constraints file to be written there)
      const named = emptyDeviceFolder(benchNow, files);
      if (named) {
        into = named.folder;
        write = { path: BENCH_PATH, text: named.text };
        if (/^constraints\/[^/]+$/.test(project.constraints ?? '')) project = { ...project, constraints: `${into}/${project.constraints}` };
      }
    }
    return { ...base, project, moves, relink: moves.length > 0, ...(write ? { write } : {}),
      done: [project.board ? `its board ${project.board}` : 'its device, no board yet', ...(text ? [`its ${project.board ? 'board' : 'device\'s chip'} placed on its bench ${BENCH_PATH}`] : []),
        ...(into && moves.length ? [`its files moved into its device's folder, ${into}/ (${moves.map(m => m.from).join(', ')})`] : []), `its constraints file ${project.constraints}, to be written`] };
  }
  const c = toCircuit(pj, generated);
  // (its board's part off its bench, #6834: a Circuit project's bench holds no board)
  const off = texts[BENCH_PATH] != null ? benchWithoutBoards(texts[BENCH_PATH]) : null;
  return { ...base, project: c.project, lost: [...c.lost, ...(off ? [`its board's part on its bench ${BENCH_PATH} (${off.gone.join(', ')}), and its wires' ends there`] : [])],
    ...(off ? { write: { path: BENCH_PATH, text: off.text } } : {}) };
}

// why a multi-device project cannot go down to `to`: core/mode-parts.js downRefusal of its System and its bench's cables
function systemDownRefusal(pj, to, files, texts) {
  const r = projectSystem(pj, { files, texts });
  if (!r.model) return null;
  let cables = [];
  try { cables = isSystemFile(r.system) ? [] : JSON.parse(texts[r.system] ?? '{}').cables ?? []; } catch { /* unread: none */ }
  return downRefusal(pj.name, to, r.model, cables);
}

// a processor board's project's node (its System's one node), or null
const processorNode = (pj, files, texts) => projectSystem(pj, { files, texts }).model?.nodes?.[0]?.id ?? null;

/** What a mode change does, said: its first line, then a WARNING line for each thing lost, a line for each done. */
export function modeChangeText(name, to, plan) {
  const head = `${name}: ${START_PHRASE[to]} now${plan.down ? ' (nothing deleted: what left the project stays on the disk)' : ' (nothing lost)'}.`;
  return [head, ...plan.done.map(d => `  ${d}`), ...plan.lost.map(l => `WARNING: lost: ${l}`)].join('\n');
}

/** Why a change down is refused unconfirmed (the MCP's set_design_properties mode without confirm): what would be lost, each said. */
export const confirmText = (name, to, plan) => `going down to ${START_PHRASE[to]} loses, in '${name}': ${plan.lost.join('; ')}. Give confirm true to do it (nothing is deleted from the disk).`;
