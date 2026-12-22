// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Convert to Schematic of a circuit (#3901; core/circuit-to-sch-apply.js, as the MCP's convert_drawing): its row's menu's
// in the Design pane and, for the bench of a project with no device, the project's row's. Loaded when it is first run.
import { S } from './app.js';
import { commandError, commandWarning, uiLog } from './console.js';
import { reloadProject } from './project.js';
import { saveAll } from './processes.js';
import { openSch } from './drawings.js';
import { pageStore, serialDrawings } from './page-store.js';
import { convertCircuit } from '/core/circuit-to-sch-apply.js';
import { TO_SCHEMATIC } from '/core/circuit-to-sch.js';

/** The circuit at `path` made a new schematic beside it, opened; why it cannot be, in the console. */
export async function convertCircuitToSchematic(path) {
  if (!await saveAll()) return;
  try {
    const layout = await (await import('./elk.js')).elkLayout();
    const r = await serialDrawings(() => convertCircuit(pageStore(), S.project.name, path, { layout }));
    if (r.errors) { commandError(TO_SCHEMATIC, r.errors); return; }
    for (const l of r.lines) uiLog(l, /^Circuit /.test(l) ? 'ok' : 'info');
    if (r.warnings.length) commandWarning(TO_SCHEMATIC, r.warnings);
    await reloadProject(false);
    openSch(r.path);
  } catch (e) { commandError(TO_SCHEMATIC, e.message); }
}
