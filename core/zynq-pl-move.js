// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A function of a Zynq device's PS program moved into the PL, and moved back, in the project (#9246, step 3; the maintainer's
// decisions: a command on the function, one function a device): the texts core/zynq-partition.js's, written over a project
// store `P` with the device's `psFn` set (core/zynq-ps-map.js), or taken off. Into the PL: the function's HLS source,
// <device>/<function>.c, its driver in the program in its place. Back: the function as its HLS source has it now, its edits
// included, that source sent to the trash (the function's C has one copy). All is checked before anything is written: the
// source is made into hardware for its device as its build makes it (core/zynq-pl-fn.js), and its modules' names are free.
// The interface's (web/js/zynq-move-ui.js, through the page's store) and the MCP's move_function
// (server/mcp-zynq-move.js) alike, each running it whole or not at all. Loaded when used. Isomorphic ES module, no DOM.
//
//   const r = await moveFunction(P, 'proj', { fn: 'gcd', to: 'pl', device: null, file: null });
//   r -> { device, function, to, program, source, lines, warnings }; an Error says why nothing was done
import { BENCH_PATH, readBenchModel, partNodeKind } from './bench-doc.js';
import { setNodeProps } from './bench-node.js';
import { compile } from './compile.js';
import { normalizeCircuit } from './circuit.js';
import { partDefOf } from './circuit-parts.js';
import { singleBenchSystem } from './project-bench-model.js';
import { systemOnBench } from './project-devices.js';
import { readRegmap } from './regmap.js';
import { functionPlace, moveToPl, moveToPs } from './zynq-partition.js';
import { plFunction } from './zynq-pl-fn.js';
import { fnErrors, windowHex } from './zynq-pl-slaves.js';
import { psOfBoard, zynqBoardsSaid } from './zynq-ps.js';
import { psProgram } from './zynq-ps-compile.js';
import { psFnName, psFnProblems } from './zynq-ps-map.js';

const named = (p) => String(p.label || p.id);
const lc = (s) => String(s ?? '').toLowerCase();

// the bench `m`'s Zynq devices: [{ part, node }], each node as its run and its build read it
function zynqDevices(pj, m) {
  const sys = systemOnBench(pj) ? readBenchModel(JSON.stringify(m), { path: BENCH_PATH, project: pj.name }).system : singleBenchSystem(pj, m, BENCH_PATH);
  return (m.parts ?? []).filter((p) => partNodeKind(p, partDefOf(p)) === 'fpga').map((part) => ({ part, node: sys?.nodes.find((n) => n.id === named(part)) }))
    .filter(({ node }) => node && psOfBoard(node.board, node.variant));
}

// the device asked for: `device` its name, else the one whose folder `file` is in, else the one with the function `fn` in the PL, else the only one
function deviceOf(all, { device, file, fn }) {
  const names = all.map((d) => d.node.id).join(', ');
  if (!all.length) throw new Error(`the project has no device with a processing system (a Zynq board's: ${zynqBoardsSaid()})`);
  if (device) {
    const d = all.find((x) => lc(x.node.id) === lc(device));
    if (!d) throw new Error(`no device '${device}' with a processing system on the bench (${names})`);
    return d;
  }
  const at = file && all.find((x) => file.startsWith(`${x.node.id}/`)), has = all.filter((x) => psFnName(x.node.psFn) === fn);
  if (at || all.length === 1) return at || all[0];
  if (has.length === 1) return has[0];
  throw new Error(`the bench has ${all.length} devices with a processing system (${names}): name one`);
}

// the C file of the node's program where `fn` is in `place` ('ps' or 'pl'; `file` the one asked for): { path, text }
async function programWith(node, files, read, fn, place, file) {
  const prog = psProgram(node, files);
  if (prog.error) throw new Error(prog.error);
  const units = prog.units.filter((f) => /\.c$/i.test(f));
  if (file && !units.includes(file)) throw new Error(`${file} is no C file of ${node.id}'s PS program (${units.join(', ')})`);
  let other = null;
  for (const path of file ? [file] : units) {
    const text = await read(path), is = functionPlace(text, fn);
    if (is === place) return { path, text };
    if (is) other = path;
  }
  if (other) throw new Error(place === 'ps' ? `${other}: ${fn} is in the PL already` : `${other}: ${fn} is in the PS: nothing to move back`);
  throw new Error(`no function ${fn} in ${node.id}'s PS program (${(file ? [file] : units).join(', ')})`);
}

const thrown = (errors, path) => new Error(errors.map((e) => `${path}:${e.line}: ${e.message}`).join('\n'));

// the modules Silinx HLS makes of `fn` (its registers' and its core's) must not be the project's already
async function nameTaken(P, name, fn) {
  const lib = compile((await P.readSources(name)).filter((s) => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog')));
  const m = [...lib.modules.values()].find((x) => [fn, `${fn}_core`].some((n) => lc(n) === lc(x.name)));
  const at = m?.file ? ` (${m.file})` : '';
  return m ? `the function ${fn} in the PL makes a module ${m.name}, which the project has already${at}: rename one of them` : null;
}

async function toPl(P, name, ctx, fn, file) {
  const { m, part, node, files, read } = ctx, id = node.id, source = `${id}/${fn}.c`;
  // (the same function again: programWith's word, in the PL already)
  if (node.psFn && psFnName(node.psFn) !== fn) throw new Error(`${id}: its program's function ${psFnName(node.psFn)} is in the PL (${node.psFn}): one function a device, for now; move it back first`);
  const prog = await programWith(node, files, read, fn, 'ps', file);
  if (files.some((f) => lc(f) === lc(source))) throw new Error(`${source} is in the project already: the function's HLS source would be written there`);
  const r = moveToPl(prog.text, fn, { file: prog.path });
  if (r.errors.length) throw thrown(r.errors, prog.path);
  const next = { ...node, psFn: source }, hw = plFunction(next, r.hls);
  if (hw.error) throw new Error(hw.error);
  const map = node.psMap ? readRegmap(await read(node.psMap)).regmap ?? null : null;
  const wrong = [...psFnProblems(next, [...files, source]), ...fnErrors(hw, { name: node.module ?? 'top' }, map).map((e) => `${id}: ${e}`)];
  if (wrong.length) throw new Error(wrong.join('\n'));
  const taken = await nameTaken(P, name, fn);
  if (taken) throw new Error(taken);
  const set = setNodeProps(m, part.id, { psFn: source });
  if (set.error) throw new Error(set.error);
  await P.writeFile(name, source, r.hls);
  await P.writeFile(name, prog.path, r.program);
  await P.writeFile(name, BENCH_PATH, JSON.stringify(set.model, null, 2));
  return { program: prog.path, source, warnings: r.warnings.map((w) => `${prog.path}:${w.line}: Silinx HLS: ${w.message}`),
    lines: [`${id}: ${fn} moved into the PL: its C in ${source}, for Silinx HLS; in ${prog.path}, a driver of its registers at ${windowHex(hw)}`] };
}

async function toPs(P, name, ctx, fn, file) {
  const { m, part, node, files, read } = ctx, id = node.id, own = psFnName(node.psFn) === fn, source = own ? node.psFn : `${id}/${fn}.c`;
  const prog = await programWith(node, files, read, fn, 'pl', file);
  if (!files.includes(source)) throw new Error(`${id}: no HLS source ${source} in the project: ${fn}'s C is there, not in ${prog.path}`);
  const r = moveToPs(prog.text, await read(source), fn, { file: prog.path });
  if (r.errors.length) throw thrown(r.errors, prog.path);
  const set = own ? setNodeProps(m, part.id, { psFn: '' }) : null;
  if (set?.error) throw new Error(set.error);
  await P.writeFile(name, prog.path, r.program);
  if (set) await P.writeFile(name, BENCH_PATH, JSON.stringify(set.model, null, 2));
  await P.deleteFile(name, source, { trash: true });
  return { program: prog.path, source, warnings: [], lines: [`${id}: ${fn} moved back into the PS: its C in ${prog.path}, as ${source} had it; ${source} sent to the trash`] };
}

/** The function `fn` of the project `name`'s Zynq device `device` moved `to` 'pl' or 'ps' (`file`: the program's C file it is
 *  in, else found): what was written, said; an Error, before anything is written, when it cannot be. */
export async function moveFunction(P, name, { fn, to, device = null, file = null }) {
  const ctx = await zynqContext(P, name, { device, file, fn });
  const r = await (to === 'pl' ? toPl : toPs)(P, name, ctx, fn, file);
  return { device: ctx.node.id, function: fn, to, ...r };
}

/** The Zynq device of the project `name` a command on its program's function `fn` is for: { m: the bench, part, node, files,
 *  read }; an Error when there is none, or several and none said. */
export async function zynqContext(P, name, { device = null, file = null, fn }) {
  const files = await P.fileTree(name);
  if (!files.includes(BENCH_PATH)) throw new Error(`the project has no bench (${BENCH_PATH}): no device with a PS program`);
  const pj = await P.readProject(name), read = (f) => P.readFile(name, f), m = normalizeCircuit(JSON.parse(await read(BENCH_PATH)));
  return { ...deviceOf(zynqDevices(pj, m), { device, file, fn }), m, files, read };
}

/** The function `fn` of the device's program as both sides have it, wherever it is now (nothing written): { path,
 *  place, source, program: the program with it in the PS, hls: its HLS source, node: the device with it in the PL }. */
export async function bothSides(ctx, fn, file) {
  const { node, files, read } = ctx;
  let prog, place = 'pl';
  try { prog = await programWith(node, files, read, fn, 'pl', file); } catch { prog = await programWith(node, files, read, fn, place = 'ps', file); }
  const own = psFnName(node.psFn) === fn, source = own ? node.psFn : `${node.id}/${fn}.c`;
  if (place === 'pl' && !files.includes(source)) throw new Error(`${node.id}: no HLS source ${source} in the project: ${fn}'s C is there, not in ${prog.path}`);
  const hls = place === 'pl' ? await read(source) : null;
  const r = place === 'pl' ? moveToPs(prog.text, hls, fn, { file: prog.path }) : moveToPl(prog.text, fn, { file: prog.path });
  if (r.errors.length) throw thrown(r.errors, prog.path);
  return { path: prog.path, place, source, program: place === 'pl' ? r.program : prog.text, hls: hls ?? r.hls, node: { ...node, psFn: source } };
}
