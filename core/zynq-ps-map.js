// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq node's PS–PL register map (#4688, part 2b): `psMap`, an AXI4-Lite register map (core/regmap.js, bus 'axi') of the
// node's folder, whose registers its module and its PS's program share. With one, the node's PL is built from Silinx's
// top (core/zynq-pl-top.js: the PS7, its M_AXI_GP0 bridged to the map's slave, the module) in place of its module alone
// (core/zynq-pl-build.js); its PS's program includes the map's header (the editor's Header, ps/<name>.h). Its place,
// its checks and its description here. And the PS's GPIO over EMIO (#9245): `psEmio`, { line: pin }, lines of the GPIO's
// banks 2 (0 to 31) and 3 (32 to 63) on pins of the board named as its description names them ({ 0: 'led[0]', 1: 'sw[0]' }),
// which gives each its direction (an LED's an output, a switch's an input, a header's both ways); the PL's top brings
// them out. And a function of the PS's program in the PL (#9246): `psFn`, its Silinx HLS source, a .c of the node's folder
// (not its ps/) named as its function (zybo/gcd.c: gcd). A node with a map, a function or EMIO lines is built from that top.
// Isomorphic module (browser + Node).
import { relInNode, relPathError } from './bench-layout.js';
import { isIdent } from './ident.js';
import { isRegmapFile, readRegmap } from './regmap.js';
import { psOfBoard, psNodeRoot, isPsPath } from './zynq-ps.js';
import { resolveBoard } from './devices.js';
import { psAlone, psAloneName, psTopName, psTopped } from './project-devices.js';

export { psTopName };
/** The top the FPGA node `n` is built from, its bitstream's name: Silinx's with a map, a function or EMIO lines, else its module. */
export const builtTopName = (n) => (psTopped(n) ? psTopName(psAlone(n) ? psAloneName(n) : n.module) : n.module);
// a node's PL built from that top, in a few words: of a node with no module (#9657), its device's name on it
const builtAs = (n) => (psAlone(n) ? `its PL built as ${builtTopName(n)}: the PS7, no module of its own` : `its PL built as ${psTopName(n.module ?? 'top')}: the PS7 and ${n.module ?? 'its module'}`);

/** Why `path` cannot be node `id`'s PS–PL map (a .regs.json of its folder; a single device project's, `id` null, the project's), or null. */
export function psMapError(path, id) {
  const s = String(path ?? ''), rel = id ? relInNode(s, id) : (relPathError(s) ? null : s);
  if (rel == null) return `its PS–PL register map ${s} is not in ${id ? `${id}/` : 'the project'}`;
  if (!isRegmapFile(s)) return `its PS–PL register map ${s} is not a register map (.regs.json)`;
  return null;
}

/** The PS–PL map problems of FPGA node `n` (its `psMap`), each a sentence: its board with no PS, its place, a map the
 *  project has not (`files`), a map not on AXI4-Lite (`texts`: the project's texts by path, when read). */
export function psMapProblems(n, files = null, texts = null) {
  if (!n?.psMap) return [];
  const out = [];
  if (!psOfBoard(n.board, n.variant)) out.push(`${n.id}: the board ${n.board ?? '(none)'} has no processing system (its PS–PL register map ${n.psMap})`);
  const where = psMapError(n.psMap, psNodeRoot(n, files));
  if (where) out.push(`${n.id}: ${where}`);
  else if (files && !files.includes(n.psMap)) out.push(`${n.id}: no register map ${n.psMap} in the project`);
  else if (texts?.[n.psMap] != null) {
    const r = readRegmap(texts[n.psMap]);
    if (r.error) out.push(`${n.id}: ${n.psMap}: ${r.error}`);
    else if (r.regmap.bus !== 'axi') out.push(`${n.id}: its PS–PL register map ${n.psMap} is on ${r.regmap.bus.toUpperCase()}, not AXI4-Lite`);
  }
  return out;
}

/** Node `n`'s PS–PL map in a few words (describeSystem's), or null. */
export const psMapSummary = (n) => (n?.psMap ? `its PL built as ${psTopName(n.module ?? 'top')}: the PS7, its M_AXI_GP0 on the registers of ${n.psMap}, and ${n.module ?? 'its module'}` : null);

// ---- a function of the PS's program in the PL (#9246)

/** The function of the HLS source `path`: its file's name. */
export const psFnName = (path) => String(path ?? '').split('/').pop().replace(/\.c$/i, '');

/** Why `path` cannot be node `id`'s function's HLS source (a .c of its folder, not its ps/, named as a C function), or null. */
export function psFnError(path, id) {
  const s = String(path ?? ''), rel = id ? relInNode(s, id) : (relPathError(s) ? null : s);
  if (rel == null) return `its PL function's source ${s} is not in ${id ? `${id}/` : 'the project'}`;
  if (isPsPath(rel)) return `its PL function's source ${s} is in the PS's program's folder: the program would define the function twice`;
  if (!/\.c$/i.test(s) || !isIdent(psFnName(s))) return `its PL function's source ${s} is not a .c named as its function (gcd.c)`;
  return null;
}

/** The problems of FPGA node `n`'s function in the PL (its `psFn`), each a sentence: its board with no PS, its place, a file
 *  the project has not (`files`), no program to call it. Its C is Silinx HLS's to check (core/zynq-pl-fn.js). */
export function psFnProblems(n, files = null) {
  if (!n?.psFn) return [];
  const out = [];
  if (!psOfBoard(n.board, n.variant)) out.push(`${n.id}: the board ${n.board ?? '(none)'} has no processing system (its PL function ${n.psFn})`);
  const where = psFnError(n.psFn, psNodeRoot(n, files));
  if (where) out.push(`${n.id}: ${where}`);
  else if (files && !files.includes(n.psFn)) out.push(`${n.id}: no PL function's source ${n.psFn} in the project`);
  if (!n.ps) out.push(`${n.id}: its PL function ${n.psFn} has no PS program to call it`);
  return out;
}

/** Node `n`'s function in the PL in a few words (describeSystem's), or null. */
export function psFnSummary(n) {
  if (!n?.psFn) return null;
  const said = `its program's function ${psFnName(n.psFn)} in the PL (${n.psFn})`;
  return n.psMap ? said : `${builtAs(n)}; ${said}`;
}

// ---- the PS's GPIO over EMIO (#9245)

/** A Zynq FPGA node's PS, a node of the run of its own (#4689): its name. */
export const psNodeId = (id) => `${id}_ps`;
/** The PS's node's pin of its EMIO line `line`, the PL's top's port's name (core/zynq-pl-top.js). */
export const emioPin = (line) => `emio_${line}`;

// a board's pin by its name in its description, led[0] (led<0>, LED[0]; its name alone when it has one pin): { name,
// dir, loc, res, idx }, or { error }
function boardPin(r, boardId, text) {
  const m = /^(\w+?)(?:\[(\d+)\]|<(\d+)>)?$/.exec(String(text ?? '').trim());
  const res = m && r.resources.find((x) => x.name.toLowerCase() === m[1].toLowerCase()), i = m?.[2] ?? m?.[3];
  const loc = res && (i != null || res.pins.length === 1) ? res.pins[Number(i ?? 0)] : null;
  if (!loc) return { error: `on ${text}, no pin of the ${boardId}${res ? ` (its ${res.name}: ${res.name}[0] to ${res.name}[${res.pins.length - 1}])` : ''}` };
  if (res.group === 'Clock') return { error: `on ${text}, a clock of the ${boardId}` };
  return { name: res.pins.length === 1 ? res.name : `${res.name}[${Number(i)}]`, dir: res.dir, loc: String(loc).toUpperCase(), res, idx: Number(i ?? 0) };
}

/** The EMIO lines `emio` ({ line: pin }) on the board `board` (its variant `variant`): { lines: [{ line, name, dir, loc, res,
 *  idx }] in their order (those with no problem), errors: [text] }. */
export function emioLines(emio, board, variant) {
  const entries = Object.entries(emio ?? {}), lines = [], errors = [];
  if (!entries.length) return { lines, errors };
  if (!psOfBoard(board, variant)) return { lines, errors: [`the board ${board ?? '(none)'} has no processing system (its PS's EMIO lines)`] };
  const r = resolveBoard(board, { variant });
  for (const [k, text] of entries) {
    const line = /^\d+$/.test(k) ? Number(k) : NaN;
    if (!(line <= 63)) { errors.push(`the PS's EMIO line ${k} is not one of its GPIO's 0 to 63`); continue; }
    const p = boardPin(r, board, text);
    if (p.error) { errors.push(`the PS's EMIO line ${line} is ${p.error}`); continue; }
    const other = lines.find((x) => x.loc === p.loc);
    if (other) errors.push(`the PS's EMIO lines ${other.line} and ${line} are both on ${p.name}`);
    else lines.push({ line, ...p });
  }
  return { lines: lines.sort((a, b) => a.line - b.line), errors };
}

/** The names of the pins of the board `board` an EMIO line may be on, its clocks left out, in its description's order; none
 *  with no PS. */
export function emioPinNames(board, variant) {
  if (!psOfBoard(board, variant)) return [];
  return resolveBoard(board, { variant }).resources.filter((x) => x.group !== 'Clock').flatMap((x) => x.pins.map((loc, i) => (x.pins.length === 1 ? x.name : `${x.name}[${i}]`)));
}

/** The edit of `was` that adds a line, Properties' + EMIO Line: the lowest line with none, on the board's first pin that no
 *  line and no port of the module (`pins`, { port: loc }) is on; null with no line or no pin left. */
export function emioAdd(was, board, variant, pins = {}) {
  const line = [...Array(64).keys()].find((k) => !(was ?? {})[k]);
  const at = (name) => emioLines({ 0: name }, board, variant).lines[0].loc;
  const taken = new Set([...emioLines(was, board, variant).lines.map((x) => x.loc), ...Object.values(pins ?? {}).map((l) => String(l).toUpperCase())]);
  const pin = line === undefined ? null : emioPinNames(board, variant).find((x) => !taken.has(at(x)));
  return pin ? { [line]: pin } : null;
}

/** The edit of `was` that gives the pin of the line `from` to the line `to`; a line `to` already on a pin takes `from`'s number. */
export const emioRenumber = (was, from, to) => ({ [from]: (was ?? {})[to] ?? null, [to]: was[from] });

/** The FPGA node `n`'s EMIO lines (emioLines' lines; none on a board with no PS). */
export const nodeEmio = (n) => emioLines(n?.psEmio, n?.board, n?.variant).lines;

/** An edit's `psEmio` ({ line: pin }) merged into `was`, a line null or '' removed, null them all: { emio } (each pin by
 *  its board's name) or { error }. */
export function editEmio(was, edit, board, variant) {
  if (edit != null && edit !== '' && (typeof edit !== 'object' || Array.isArray(edit))) return { error: "its PS's EMIO lines are { line: pin }, as { \"0\": \"led[0]\", \"1\": \"sw[0]\" }" };
  const next = edit ? { ...(was ?? {}), ...edit } : {};
  for (const k of Object.keys(next)) if (next[k] == null || next[k] === '') delete next[k];
  const r = emioLines(next, board, variant);
  return r.errors.length ? { error: r.errors.join('; ') } : { emio: Object.fromEntries(r.lines.map((x) => [x.line, x.name])) };
}

/** The EMIO problems of FPGA node `n` (its `psEmio`), each a sentence: emioLines', and a line on a pin one of its module's
 *  ports is on (its `pins`). */
export function psEmioProblems(n) {
  const r = emioLines(n?.psEmio, n?.board, n?.variant), ports = psAlone(n) ? [] : Object.entries(n?.pins ?? {});   // (no module, #9657: a constraints file left has no port of its)
  const taken = r.lines.flatMap((x) => ports.filter(([, loc]) => String(loc).toUpperCase() === x.loc).map(([p]) => `the PS's EMIO line ${x.line} is on ${x.name} (pin ${x.loc}), where its module's port ${p} is`));
  return [...r.errors, ...taken].map((e) => `${n.id}: ${e}`);
}

const DIR_TEXT = { in: 'an input', out: 'an output', inout: 'both ways' };
/** Node `n`'s EMIO lines in a few words (describeSystem's), or null. */
export function psEmioSummary(n) {
  const lines = nodeEmio(n);
  if (!lines.length) return null;
  const said = `its PS's GPIO over EMIO: ${lines.map((x) => `line ${x.line} on ${x.name} (${DIR_TEXT[x.dir]})`).join(', ')}`;
  return n.psMap || n.psFn ? said : `${builtAs(n)}; ${said}`;
}
