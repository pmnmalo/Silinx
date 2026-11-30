// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor node's memory report kept by the local server (#6542): Implement's Build writes it in the node's build
// folder (core/mcu-memory.js memoryReportPath), View Memory Report opens it, the MCP's get_report memory reads it.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { memoryReportPath, memoryReportText } from '../core/mcu-memory.js';

/** The node's memory report (core/mcu-memory.js firmwareMemory's or pythonMemory's) written in its build folder. */
export async function writeMemoryReport(name, memory) {
  const file = P.safeJoin(P.projectDir(name), memoryReportPath(memory.node));
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, memoryReportText(memory));
}

/** The node `id`'s memory report's text, or null (no Build yet). */
export const readMemoryReport = (name, id) => fs.readFile(P.safeJoin(P.projectDir(name), memoryReportPath(id)), 'utf8').catch(() => null);
