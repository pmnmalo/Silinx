// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Where a register map's header is written (#5288, #8947 then #8948): the Header button's place (web/js/drawings-regs.js)
// and the MCP's related_view header's, the same function. The map's (`path`) System's first microcontroller's folder
// (#5488, <id>/<name>.h), else firmware/<name>.h; an AXI4-Lite map's its Zynq node's ps/ (#4688: the node whose folder
// holds the map, <id>/ps/<name>.h; a single device project's ps/<name>.h). A microcontroller that runs Python has its
// module there in the header's place, <id>/<name>.py (#10769, core/regmap-py.js). Isomorphic module (browser + Node).
import { devicesInFoldersOf } from './devices-in-folders.js';
import { projectBenchModel } from './project-bench-model.js';
import { projectDeviceInfo } from './project-device-info.js';
import { nodeArch } from './bench-doc.js';
import { runsPython } from './device-classes.js';

// the bench's microcontroller the map's program is (its first; a map on SPI or I²C), or null
const programOf = (m, pj, viewed) => (m.bus !== 'axi' && devicesInFoldersOf(pj, viewed) ? projectDeviceInfo(pj, viewed).nodes.find(n => n.kind === 'mcu') ?? null : null);
const inPython = n => !!n && runsPython(nodeArch(n)) && n.lang !== 'c';

/** The path of the header of the register map `m` (its file `path`) of the project `pj` (`viewed` { files, texts }): a
 *  Python device's its module, <name>.py. */
export function regmapHeaderPath(m, path, pj, viewed) {
  if (m.bus === 'axi') {
    const folders = devicesInFoldersOf(pj, viewed), id = String(path).includes('/') ? String(path).split('/')[0] : null;
    const { model } = folders && projectDeviceInfo(pj, viewed).system ? projectBenchModel(pj, viewed) : { model: null };
    return `${id && model?.nodes.some(n => n.id === id && n.kind === 'fpga') ? `${id}/` : ''}ps/${m.name}.h`;
  }
  const mcu = programOf(m, pj, viewed);
  return `${mcu?.id ?? 'firmware'}/${m.name}.${inPython(mcu) ? 'py' : 'h'}`;
}

/** The header the Header button writes for the register map `m` (its file `path`), the interface's and the MCP's:
 *  { file, code, message } (where it goes, its text, what is said once written), or { error } for a map in error, or one
 *  whose name a Python program cannot import. */
export async function regmapHeaderToWrite(m, path, pj, viewed) {
  const { checkRegmap } = await import('./regmap.js');
  const name = String(path).split('/').pop();
  const errors = checkRegmap(m).filter(x => x.severity === 'error');
  if (errors.length) return { error: `${name}: ${errors.map(x => x.message).join('; ')}: no header written` };
  const file = regmapHeaderPath(m, path, pj, viewed), mcu = programOf(m, pj, viewed);
  if (inPython(mcu)) return pythonModule(m, name, file, mcu, projectBenchModel(pj, viewed).model);
  const { regmapHeader } = await import('./regmap-c.js');
  return { file, code: regmapHeader(m).code, message: `Wrote ${file}, the header of ${name}.` };
}

// a Python device's module (#10769), its use said for the device's interface of the map's bus
async function pythonModule(m, name, file, mcu, model) {
  const [{ regmapModule, moduleNameError }, { RUNTIME_NAMES }] = await Promise.all([import('./regmap-py.js'), import('./boards-mcu.js')]);
  const bad = moduleNameError(m.name) ?? (mcu.files.some(f => f.toLowerCase() === file.toLowerCase()) ? `${file} is ${mcu.id}'s program` : null);
  if (bad) return { error: `${name}: ${bad}: no module written` };
  const bus = model?.nodes.find(n => n.id === mcu.id)?.interfaces?.find(i => i.kind === m.bus)?.name;
  return { file, code: regmapModule(m, { board: mcu.board, runtime: mcu.runtime, bus }).code, message: `Wrote ${file}, the ${RUNTIME_NAMES[mcu.runtime ?? 'micropython']} module of ${name}.` };
}
