// Any project's System (roadmap #5416's phase 3: every project a System), read only: the model of a System document
// (core/bench-doc.js: format, version, name, nodes, links) for every project. A multi-device project's is its System document
// as it reads (its top: one whose bench holds several devices, with no module as its top); any other's is derived here from its silinx.json (its node a System's, #7200) and
// nothing written (no .sys.json; silinx.json as it is): one node, no link. The FPGA node carries its project's board (its
// variant the board's for the device), device, top module and constraints as silinx.json says them; a design project's node
// (kind design: drawings simulated, no board) its top module. core/project-device-info.js reads its nodes from here.
// Isomorphic module (browser + Node).
import { systemOnBench, noDevice } from './project-devices.js';
import { SYSTEM_FORMAT, SYSTEM_VERSION, benchFileOf, readBenchModel, BENCH_PATH } from './bench-doc.js';
import { resolveBoard } from './devices.js';
import { baseLang } from './bench-layout.js';
import { deviceDir } from './import-source.js';
import { BOARD_PARTS } from './circuit-boards.js';
import { isFpga } from './bench-constraints.js';

// the board's variant for the project's device (the Basys2's 100 or 250), none when the board has none or is not known
function variantOf(board, device) {
  if (!board) return null;
  try { return resolveBoard(board, { part: device?.part })?.variant?.id ?? null; } catch { return null; }
}

// whether the project `pj`'s bench holds no device (#7892: a project is what its bench holds): its bench's text among
// `texts` read, else the devices it was read with (onBench), else (a description read without its bench: a test's, one
// a change of mode rewrote in memory) its profile as it was kept
function benchHoldsNone(pj, texts) {
  if (texts?.[BENCH_PATH] != null) {
    const r = readBenchModel(texts[BENCH_PATH], { path: BENCH_PATH, project: pj.name });
    if (!r.error) return r.system.nodes.every((n) => n.circuit != null);   // (its circuits' nodes alone)
  }
  return noDevice(pj);
}

// the folder of a lone Zynq's PS program (zybo of zybo/ps/main.c) or of its register map (zybo/cnt.regs.json) or its function in the PL (zybo/gcd.c), or null
const psDirOf = (pj) => /^([A-Za-z]\w*)\/ps\//.exec(String(pj.ps ?? ''))?.[1] ?? /^([A-Za-z]\w*)\/[^/]+$/.exec(String(pj.psMap ?? pj.psFn ?? ''))?.[1] ?? null;

/** The one node of a project that is no multi-device System (#5416, #7200's step 3: a node as a System's, no `implicit` of its
 *  own): an FPGA project's, its id its device's folder, or, its bench holding no device, a design and simulation one's. */
function singleNode(pj, texts) {
  // (its base language the project's preferred HDL, #5488)
  const at = { pins: {}, interfaces: [], x: 0, y: 0 };
  if (benchHoldsNone(pj, texts)) return { id: 'design', kind: 'design', module: pj.top || null, board: null, device: null, constraints: null, lang: baseLang({ kind: 'design' }, pj.preferredLanguage), ...at };
  const variant = variantOf(pj.board, pj.device);
  // (its id its device's folder, its bench's part's label, when its files are in one (#7013, #7200's step 2: a single
  // device's node a real one, as a multi-device project's, core/bench-doc.js); else fpga, a project of before at its root)
  // (a Zynq board's PS's program, in its device's folder's ps/, #4686, #7200)
  // (a Zynq's, its files at its folder's root, zybo/counter.xdc: its PS's program's or its register map's folder, #9683)
  return { id: deviceDir(pj) ?? psDirOf(pj) ?? 'fpga', kind: 'fpga', module: pj.top || null, board: pj.board ?? null, ...(variant != null ? { variant: String(variant) } : {}),
    device: pj.device ?? null, constraints: pj.constraints ?? null, ...(pj.capture ? { capture: pj.capture } : {}), ...(pj.ps ? { ps: String(pj.ps) } : {}), ...(pj.psClocks ? { psClocks: pj.psClocks } : {}), ...(pj.psMem ? { psMem: String(pj.psMem) } : {}),
    ...(pj.psMap ? { psMap: String(pj.psMap) } : {}), ...(pj.psFn ? { psFn: String(pj.psFn) } : {}), ...(pj.psEmio ? { psEmio: pj.psEmio } : {}), lang: baseLang({ kind: 'fpga' }, pj.preferredLanguage), ...at };
}

// the circuits among a project's texts (#7716), or null when there is none
const circuitTexts = (texts) => { const c = Object.entries(texts).filter(([f]) => /\.circ\.json$/i.test(f)); return c.length ? Object.fromEntries(c) : null; };

/** A project's System: { model ({ format, version, name, nodes, links }, or null when its System document is missing or
 *  cannot be read), implicit (derived from silinx.json, nothing written), system (its System document's path, or null),
 *  error (why it cannot be read, or null) }. `files` the project's paths (its file tree), `texts` their texts (its
 *  System document's at least; its circuits' for a bench's sub-circuits' devices, #7716). */
export function projectBenchModel(pj, { files = [], texts = {} } = {}) {
  const p = pj || {};
  // (a System document the project's System when it is its top: a multi-device project's with no module as its top, #5440)
  if (!systemOnBench(p) || p.top) {   // (what its bench holds, #7925: a System document of before is read by its migration alone)
    return { model: { format: SYSTEM_FORMAT, version: SYSTEM_VERSION, name: String(p.name ?? 'system'), nodes: [singleNode(p, texts)], links: [] },
      implicit: true, system: null, error: null };
  }
  const system = benchFileOf(files) || null;
  if (!system) return { model: null, implicit: false, system: null, error: null };
  // (a bench-only project's System, its bench's, #6433: named after the project)
  // (its sub-circuits' devices its own, #7716: the circuits among `texts`)
  const r = readBenchModel(texts[system] ?? '', { path: system, project: p.name, circuits: circuitTexts(texts) });
  if (r.error) return { model: null, implicit: false, system, error: r.error };
  // (a project of before not trusted, so not migrated: its silinx.json's logic analyzer each FPGA's, as its builds had it; its
  // opening puts it on them, core/capture-migrate.js, #11281)
  const model = p.capture ? { ...r.system, nodes: r.system.nodes.map((n) => (isFpga(n) && !n.capture ? { ...n, capture: p.capture } : n)) } : r.system;
  return { model, implicit: false, system, error: null };
}

/** Why a device with no board (`id` its node) has no Try it (#8049): its Try it is its chip's on its bench, with the circuit
 *  around it, and its bench holds no chip of it. The interface's and the MCP's. */
export const bareChipRefusal = (id) => `${id}: a device with no board is tried as its chip on its bench, with the circuit around it, and its bench holds no chip of it: place its chip on the bench, or choose its board (Design Properties)`;

// (the boards whose benches held their chip before the board had a bench part: the iCEstick's, #8174 then #8365)
const CHIP_BENCHED = new Set(['icestick', 'icestick-vga']);
/** A single FPGA project's bench as a System (#7785, the bench's Try it on its drawing): the bench's (`m` its circuit, at
 *  `path`: its board's node, its circuit's, their wires' links), its FPGA node the project's own device (its top module,
 *  device, board's variant, constraints: the project's System's node); a device with no board, its own chip's node (#8049);
 *  null for any other project, or a bench with neither its board nor its chip on it. */
export function singleBenchSystem(pj, m, path) {
  if (systemOnBench(pj) && !pj?.top) return null;
  const own = projectBenchModel(pj).model.nodes[0];
  // (its board's node, else its own chip's, #8049: a device with no board on its bench as its chip, chip:<part>-<package>)
  // (a board with no bench part, #8174: its bench holds its chip, tried on its board; the iCEstick's made before it had
  // one, #8365, too)
  const chip = own.device?.part && own.device?.package ? `${own.device.part}-${own.device.package}`.toLowerCase() : null;
  if (!own.board && !chip) return null;   // (a design and simulation project's: no board)
  const r = readBenchModel(JSON.stringify(m), { path, project: pj.name });
  const onChip = (n) => !n.board && n.chip === chip;
  const fpga = r.system?.nodes.find((n) => (own.board ? n.board === own.board : onChip(n)))
    ?? (own.board && chip && (CHIP_BENCHED.has(own.board) || !BOARD_PARTS.some((d) => d.board === own.board)) ? r.system?.nodes.find(onChip) : null);
  if (!fpga) return null;
  const keep = { module: own.module, device: own.device, constraints: own.constraints, lang: own.lang, ...(own.variant != null ? { variant: own.variant } : {}),
    ...(own.board && !fpga.board ? { board: own.board } : {}) };
  const tried = ({ chip: _, ...n }) => (keep.board ? { ...n, ...keep } : { ...n, chip: _, ...keep });
  return { ...r.system, nodes: r.system.nodes.map((n) => (n === fpga ? tried(n) : n)) };
}
