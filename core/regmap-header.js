// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Where a register map's header is written (#5288, #8947 then #8948): the Header button's place (web/js/drawings-regs.js)
// and the MCP's related_view header's, the same function. The map's (`path`) System's first microcontroller's folder
// (#5488, <id>/<name>.h), else firmware/<name>.h; an AXI4-Lite map's its Zynq node's ps/ (#4688: the node whose folder
// holds the map, <id>/ps/<name>.h; a single device project's ps/<name>.h). Isomorphic module (browser + Node).
import { devicesInFoldersOf } from './devices-in-folders.js';
import { projectBenchModel } from './project-bench-model.js';
import { projectDeviceInfo } from './project-device-info.js';

/** The path of the header of the register map `m` (its file `path`) of the project `pj` (`viewed` { files, texts }). */
export function regmapHeaderPath(m, path, pj, viewed) {
  const folders = devicesInFoldersOf(pj, viewed);
  if (m.bus === 'axi') {
    const id = String(path).includes('/') ? String(path).split('/')[0] : null;
    const { model } = folders && projectDeviceInfo(pj, viewed).system ? projectBenchModel(pj, viewed) : { model: null };
    return `${id && model?.nodes.some(n => n.id === id && n.kind === 'fpga') ? `${id}/` : ''}ps/${m.name}.h`;
  }
  const mcu = folders ? projectDeviceInfo(pj, viewed).nodes.find(n => n.kind === 'mcu')?.id ?? null : null;
  return `${mcu ?? 'firmware'}/${m.name}.h`;
}

/** The header the Header button writes for the register map `m` (its file `path`), the interface's and the MCP's:
 *  { file, code, message } (where it goes, its text, what is said once written), or { error } for a map in error. */
export async function regmapHeaderToWrite(m, path, pj, viewed) {
  const { checkRegmap } = await import('./regmap.js');
  const name = String(path).split('/').pop();
  const errors = checkRegmap(m).filter(x => x.severity === 'error');
  if (errors.length) return { error: `${name}: ${errors.map(x => x.message).join('; ')}: no header written` };
  const { regmapHeader } = await import('./regmap-c.js');
  const file = regmapHeaderPath(m, path, pj, viewed);
  return { file, code: regmapHeader(m).code, message: `Wrote ${file}, the header of ${name}.` };
}
