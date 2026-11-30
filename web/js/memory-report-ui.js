// A processor node's View Memory Report (#6542): the report its last Build wrote (core/mcu-memory.js memoryReportPath,
// build/nodes/<id>/memory.txt) opened as an FPGA's reports are, or why not said. Loaded on first use.
import { S, app } from './app.js';
import { api } from './api.js';
import { logError } from './console.js';
import { memoryReportPath } from '/core/mcu-memory.js';

/** The node `id`'s memory report opened, or "no report yet" said in the console. */
export async function openMemoryReport(id) {
  const path = memoryReportPath(id);
  const text = await api.readFile(S.project.name, path).catch(() => null);
  if (text == null) { logError(`View Memory Report: no report yet for System node ${id}: run its Build first`); return; }
  app.openFile(path);
}
