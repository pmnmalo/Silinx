// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An HDL source's Try it (#9243, #7785: the maintainer's decision of 2026-12-07), its editor's button: the RTL schematic of
// its module (core/hdl-try.js: the one the cursor is in) opened with its Try it on, as View RTL Schematic then Try it. One
// that cannot be drawn or tried says why in the console. Loaded on the button's first click.
import { saveAll } from './processes.js';
import { openSchematic } from './viewers.js';
import { commandError } from './console.js';
import { designState } from './state-design.js';
import { moduleToTry } from '/core/hdl-try.js';
import { nodeOfPath } from '/core/bench-layout.js';
import { compile } from '/core/compile.js';
import { shownDevices } from './design-bench.js';
import { topSources } from './top-sources.js';

/** The module of the file `path` at the line `line` of its editor tried. */
export async function tryHdl(path, line) {
  if (!await saveAll()) return;   // (the modules as they are now, not at the last save)
  // (its own device's modules, not another's of their names, #10308)
  const device = nodeOfPath(path, (shownDevices()?.nodes ?? []).map(n => n.id));
  const m = moduleToTry(device == null ? designState.modules : modulesIn(device), path, line);
  if (m.reason) commandError('Try it', m.reason);
  else await openSchematic(m.module, { tryIt: true, device });
}

// the modules the device's folder and those it sees have, as the Design pane's list them
function modulesIn(device) {
  const role = f => designState.sources.find(s => s.path === f)?.role || 'design';
  return [...compile(topSources(designState.sources.filter(s => s.lang === 'vhdl' || s.lang === 'verilog'), null, device)).modules.values()]
    .map(m => ({ name: m.name, file: m.archFile || m.file, line: m.loc?.line || 1, role: role(m.file) }));
}
