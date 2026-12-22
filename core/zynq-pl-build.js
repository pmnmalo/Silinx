// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq node's PL top in its Implement (#4688, #9245): a node with a PS–PL register map (`psMap`) or lines of its PS's
// GPIO over EMIO (`psEmio`, core/zynq-ps-map.js) is built from the top Silinx writes (core/zynq-pl-top.js) in place of its
// module alone, its EMIO lines' pins added to its build's copy of its constraints file (the project's file kept as it
// is). The local server's (server/bench-implement.js) and the browser edition's (web/js/api-local-device.js).
// Isomorphic module (browser + Node).
import { readRegmap } from './regmap.js';
import { zynqPlTop } from './zynq-pl-top.js';
import { nodeEmio, psEmioProblems } from './zynq-ps-map.js';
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
 * text, constraints (the text added to its build's constraints file, '' with no EMIO line), said (the job's line) }; null
 * with no map and no EMIO line, its module built alone. `ports()` its module's ports, `read(path)` a project's file's
 * text ('' when it cannot be read). Throws the map's, the lines' or the wiring's error.
 */
export async function nodePlTop(node, { ports, read }) {
  if (!node.psMap && !Object.keys(node.psEmio ?? {}).length) return null;
  const wrong = psEmioProblems(node);
  if (wrong.length) throw new Error(wrong.map((e, i) => (i ? e.slice(node.id.length + 2) : e)).join('; '));
  const r = node.psMap ? readRegmap(await read(node.psMap)) : { regmap: null };
  if (r.error) throw new Error(`${node.psMap}: ${r.error}`);
  const lang = baseLang(node) === 'verilog' ? 'verilog' : 'vhdl', lines = nodeEmio(node);
  const t = zynqPlTop({ module: { name: node.module, ports: await ports() }, map: r.regmap, pins: node.pins || {}, emio: lines.map(({ line, dir }) => ({ line, dir })), lang, fixedIo: false });
  if (t.errors.length) throw new Error(`${node.id}: ${t.errors.join('; ')}`);
  const file = `${node.id}/${t.file}`;
  const holds = [node.psMap && `its M_AXI_GP0 on the registers of ${node.psMap}`, lines.length && `its GPIO's EMIO ${lines.map((x) => `${x.line} on ${x.name}`).join(', ')}`].filter(Boolean);
  return { file, top: t.top, lang, text: t.code, constraints: lines.length ? emioConstraints(node, t.emio, lines) : '',
    said: `${node.id}: its PL's top ${t.top} (${file}), written by Silinx: the PS7, ${holds.join(', ')}, and ${node.module}.` };
}
