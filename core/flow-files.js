// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The files the implementation and the Board Emulator read beside the HDL (#4591): the project's constraints (the top
// module's pins: a UCF, PCF, LPF, CST, CCF or XDC, the device's format) and the memory images the design reads
// ($readmemh, a block memory's initial contents: .mem, .hex, .coe). ISE's Implementation view lists them under the top
// module they belong to; the Design pane's Implementation view, the Silinx interface's Implement and Emulate Files tab
// (#4609, #4622) and the MCP server's project_info list them so. A design and simulation project (#3780) has none.
// Isomorphic module (browser + Node).

import { isSystemProject } from './project-kind.js';
import { noDevice } from './project-devices.js';
import { CONSTRAINTS_ALT } from '../packages/silinx-fpga/src/parts.js';

/** A constraints file's name (any family's format). */
export const CONSTRAINTS_FILE = new RegExp(`\\.(${CONSTRAINTS_ALT})$`, 'i');   // (the formats' registry's, #6071)
/** A memory image's name (the files the synthesis and the emulator read as data). */
export const MEMORY_FILE = /\.(mem|hex|coe)$/i;

/**
 * The flow's files of project `pj` (its silinx.json), of those in `fileTree` (the project's paths): its constraints first
 * (only the project's own, when it exists; a multi-device project's FPGA nodes' own, each in its node's folder, #5581, #6316;
 * the Design pane shows them under their devices too, #8069; each file once, #8300), then the memory images by path; none in build/. [{ path, kind, node? }], kind
 * 'constraints' or 'memory', node a System node's folder.
 */
export function flowFiles(pj, fileTree = []) {
  if (!pj || noDevice(pj)) return [];
  const tree = new Set(fileTree);
  const out = [];
  const nodes = isSystemProject(pj) ? [...tree].filter(f => f.includes('/') && CONSTRAINTS_FILE.test(f) && !/^build\//i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })) : [];
  // (the project's constraints file a node's too, its device's folder's: once, the node's, #8300)
  if (pj.constraints && tree.has(pj.constraints) && !nodes.includes(pj.constraints)) out.push({ path: pj.constraints, kind: 'constraints' });
  for (const path of nodes) out.push({ path, kind: 'constraints', node: path.split('/')[0] });
  const mem = [...tree].filter(f => MEMORY_FILE.test(f) && !/^build\//i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  for (const path of mem) out.push({ path, kind: 'memory' });
  return out;
}

