// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq node's PL top in its Implement (#4688, #9245): a node with a PS–PL register map (`psMap`), a function of its
// PS's program in the PL (`psFn`, #9246) or lines of its PS's GPIO over EMIO (`psEmio`, core/zynq-ps-map.js) is built from the top Silinx writes (core/zynq-pl-top.js) in place of its
// module alone, its EMIO lines' pins added to its build's copy of its constraints file (the project's file kept as it
// is). The local server's (server/bench-implement.js) and the browser edition's (web/js/api-local-device.js).
// Isomorphic module (browser + Node).
import { readRegmap } from './regmap.js';
import { zynqPlTop } from './zynq-pl-top.js';
import { nodeEmio, psEmioProblems, psFnProblems, psMapProblems } from './zynq-ps-map.js';
import { psProblems } from './zynq-ps.js';
import { psAlone, psAloneName, psTopped } from './project-devices.js';
import { singleBenchSystem } from './project-bench-model.js';
import { withNodePins } from './bench-constraints.js';
import { BENCH_PATH } from './bench-doc.js';
import { baseLang } from './bench-layout.js';
import { nodeDevice } from './bench-fpga-project.js';
import { writePins } from './constraints-format.js';

// a constraints file's lines for the top's EMIO ports, each on its board's pin with the pin's own attributes
function emioConstraints(node, ports, lines) {
  const assignments = Object.fromEntries(ports.map((p) => {
    const { loc, res } = lines.find((x) => x.line === p.line);
    return [p.port, { loc, iostandard: res.pinIostandards?.[loc] || res.iostandard, ...(res.pull ? { pull: res.pull } : {}), ...(res.drive ? { drive: res.drive } : {}), ...(res.slew ? { slew: res.slew } : {}) }];
  }));
  return `\n${writePins(nodeDevice(node), { assignments, header: "The PS's GPIO over EMIO (the device's EMIO lines), added by Silinx" })}`;
}

/**
 * The PL's top the FPGA node `node` (its `pins` its constraints file's) is built from: { file (in its folder), top, lang,
 * text, extra (its function's HDL: [{ file, lang, text }]), constraints (the text added to its build's constraints file, '' with no EMIO line), said (the job's line) }; null
 * with no map, no function and no EMIO line, its module built alone. With no module (psAlone's, #9657) the top is the
 * device's, <id>_zynq. `ports()` its module's ports, `read(path)` a project's file's
 * text ('' when it cannot be read). Throws the map's, the lines' or the wiring's error.
 */
export async function nodePlTop(node, { ports, read }) {
  if (!psTopped(node)) return null;
  const wrong = [...psFnProblems(node), ...psEmioProblems(node)];
  if (wrong.length) throw new Error(wrong.map((e, i) => (i ? e.slice(node.id.length + 2) : e)).join('; '));
  const r = node.psMap ? readRegmap(await read(node.psMap)) : { regmap: null };
  if (r.error) throw new Error(`${node.psMap}: ${r.error}`);
  const lang = baseLang(node) === 'verilog' ? 'verilog' : 'vhdl', lines = nodeEmio(node);
  const fn = node.psFn ? (await import('./zynq-pl-fn.js')).plFunction(node, await read(node.psFn)) : null;
  if (fn?.error) throw new Error(fn.error);
  const module = psAlone(node) ? { name: psAloneName(node), ports: [], none: true } : { name: node.module, ports: await ports() };
  const t = zynqPlTop({ module, map: r.regmap, pins: node.pins || {}, emio: lines.map(({ line, dir }) => ({ line, dir })), fn, lang, fixedIo: false });
  if (t.errors.length) throw new Error(`${node.id}: ${t.errors.join('; ')}`);
  const file = `${node.id}/${t.file}`;
  const holds = [node.psMap && `its M_AXI_GP0 on the registers of ${node.psMap}`, fn && `its program's function ${fn.name} (${node.psFn})`, lines.length && `its GPIO's EMIO ${lines.map((x) => `${x.line} on ${x.name}`).join(', ')}`].filter(Boolean);
  return { file, top: t.top, lang, text: t.code, extra: fn ? [{ file: `${node.id}/${fn.file}`, lang, text: fn.hdl }] : [], constraints: lines.length ? emioConstraints(node, t.emio, lines) : '',
    said: `${node.id}: its PL's top ${t.top} (${file}), written by Silinx: the PS7${module.none ? ` and ${holds.join(', ')}; the device has no module of its own` : `, ${holds.join(', ')}, and ${node.module}`}.` };
}

// ---- a Zynq device alone on its project's bench (#9683)

/** The one FPGA node of the project `pj` as its bench (`benchText`) holds it, a device alone, or null. */
export function loneNode(pj, benchText) {
  let m;
  try { m = JSON.parse(benchText); } catch { return null; }
  return singleBenchSystem(pj, m, BENCH_PATH)?.nodes.find((n) => (n.module || null) === (pj.top || null)) ?? null;
}

/** The problems of a lone Zynq device's PS (`node`, loneNode's), as Check Bench says them of one of several: its program, its
 *  clocks, its register map (`texts`: by path, when read), its function in the PL, its EMIO lines; `files` the project's paths. */
export const lonePsProblems = (node, files = null, texts = null) => (node ? [...psProblems(node, files), ...psMapProblems(node, files, texts), ...psFnProblems(node, files), ...psEmioProblems(node)] : []);

/** Where a lone device's top and its constraints file's copy are written, in its project's build folder. */
export const LONE_TOP_DIR = 'build/zynq';

/** Why the project `pj`'s toolchain `id` asked for does not build it, or null: Silinx's PL top is its toolchain's alone. */
export const loneToolchainRefusal = (pj, id) => (psTopped(pj) && ['vivado', 'quartus'].includes(id)
  ? `the PL's top Silinx writes for a register map, a PL function or EMIO lines is built by the Silinx toolchain, for now, not by ${id === 'vivado' ? 'AMD Vivado' : 'Intel Quartus Prime'}` : null);

/**
 * The project `pj`, its bench one Zynq device with a register map, a function in the PL (#9246) or EMIO lines, as it is built (#9683): { project (its top
 * Silinx's, that file and its function's HDL among its sources, its constraints file a copy with the lines' pins), texts ({ path: text }, to write
 * before the build; the project's own files as they are), said }; null for any other project, built as it is, and for a
 * simulation model's run (`steps`: the module's own, what its test bench tests). `benchText` its bench's text, `files` its
 * paths, `ports()` its module's ports, `read(path)` a file's text ('' when it cannot be read). Throws its problems.
 */
export async function loneBuild(pj, { benchText, files, ports, read, steps = [] }) {
  if (!psTopped(pj) || steps?.some((s) => /^post(synth|trans|map|par)$/.test(s))) return null;
  const bare = loneNode(pj, benchText);
  if (!bare) throw new Error(`the bench of '${pj.name}' holds no device of its top ${pj.top}`);
  const from = psAlone(bare) ? null : pj.constraints;   // (with no module of its own, #9657: its lines' alone, a file left of one it had not read)
  const wrong = [...psMapProblems(bare, files), ...psFnProblems(bare, files), ...psEmioProblems(bare)];
  if (wrong.length) throw new Error(wrong.join('; '));
  const own = from ? await read(from) : '';
  const node = from ? withNodePins({ nodes: [bare] }, { [from]: own }).system.nodes[0] : { ...bare, pins: {} };
  const t = await nodePlTop(node, { ports, read }), top = `${LONE_TOP_DIR}/${t.file}`, copy = `${LONE_TOP_DIR}/${from || `${node.id}/${t.top}.xdc`}`;
  const extra = t.extra.map((x) => ({ path: `${LONE_TOP_DIR}/${x.file}`, lang: x.lang, text: x.text }));
  return {
    project: { ...pj, top: t.top, files: [...(pj.files || []), ...extra.map(({ path, lang }) => ({ path, lang, role: 'design' })), { path: top, lang: t.lang, role: 'design' }], ...(t.constraints ? { constraints: copy } : {}) },
    texts: { ...Object.fromEntries(extra.map((x) => [x.path, x.text])), [top]: t.text, ...(t.constraints ? { [copy]: own + t.constraints } : {}) },
    said: t.said.replace(t.file, () => top),
  };
}
