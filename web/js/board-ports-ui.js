// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What New Project and Design Properties say of the project's constraints on its board (#8356, core/board-port-lines.js),
// loaded on first use (web/js/wizards.js), not at start-up: the top's ports the board has no part for, left unconnected,
// and those on another kind's part of it, each a console warning, as the MCP's new_project_from_example and
// set_design_properties say them.

import { api } from './api.js';
import { S, app } from './app.js';
import { appLog } from './console.js';
import { filesState } from './state-files.js';
import { misplacedFileLine, newProjectPinLines } from '/core/board-port-lines.js';

const text = (pj) => api.readFile(pj.name, pj.constraints).catch(() => '');

/** New Project's: the constraints the server wrote for an example on a board, the ports it has no part for. */
export async function sayNewProjectPins() {
  const pj = S.project, board = app.projectBoard();
  if (!board || !pj?.constraints || !filesState.fileTree.includes(pj.constraints)) return;
  const { topUcfPorts } = await import('./drawings.js');
  for (const l of newProjectPinLines(pj.constraints, await text(pj), { ports: topUcfPorts() ?? [], device: pj.device, board })) appLog(l, 'warn');
}

/** Design Properties': its constraints kept on another board, their ports on another kind's part of it. */
export async function sayKeptPins(pj, board) {
  const line = misplacedFileLine(pj.constraints, await text(pj), { device: pj.device, board });
  if (line) appLog(line, 'warn');
}
