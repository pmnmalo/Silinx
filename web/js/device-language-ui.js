// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's language changed in its Properties, on the bench (#7192, the project model #7189's phase 4): its node's
// sources written by hand checked first (core/bench-node.js setNodeProps, a language they cannot run in refused, named),
// then its drawings' code made again in it, as the MCP's edit_circuit does (server/mcp-circuit.js): a single device's
// every drawing's HDL in the project's language (its part's), a multi-device project's FPGA node's those of its folder,
// a microcontroller's its drawings' code. Loaded on first use.
import { S } from './app.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { saveProjectJson } from './design.js';
import { drawingsInLanguage } from './drawings-lang.js';
import { syncDrawingHdl } from './drawings.js';
import { nodeSources } from '/core/bench-node.js';
import { settingsPart } from '/core/device-settings.js';
import { relInNode } from '/core/system-layout.js';
import { isSystemProject } from '/core/project-kind.js';
import { VIEW_RE } from '/core/view-hdl.js';
import { mcuBoard } from '/core/system-doc.js';
import { partDefOf } from '/core/circuit-parts.js';
import { deviceLanguage } from '/core/preferred-language.js';

/** The sources written by hand of the bench `m`'s part `id`'s node: its folder's, but the drawings' HDL Silinx makes. */
export const uiNodeSources = (m, id) => nodeSources(m, id, filesState.fileTree || [], new Set(Object.keys(designState.hdlToSch || {})));

/** The bench `m`'s part `id`'s device once its language changed (`own`: the bench the project's): its drawings' code made
 *  again in it. */
export async function afterLanguage(m, id, own) {
  const p = m.parts.find((x) => x.id === id);
  if (!p || !S.project) return;
  const lang = p.lang === 'verilog' ? 'verilog' : p.vhdlStandard === '2008' ? 'vhdl-2008' : 'vhdl-93';
  // (a single device's: the project's language its part's, as the stores read it, #7191)
  if (own && settingsPart(m) === p && !isSystemProject(S.project)) {
    S.project.preferredLanguage = lang === 'verilog' ? 'verilog' : 'vhdl';
    if (lang === 'vhdl-2008') S.project.vhdlStandard = '2008'; else delete S.project.vhdlStandard;
    await saveProjectJson();
    await drawingsInLanguage(lang);
    return;
  }
  const node = String(p.label || p.id), inNode = (f) => relInNode(f, node) != null;
  // (an FPGA's: its own language, or with none (its (default), #7629) the project's)
  if (p.lang === 'vhdl' || p.lang === 'verilog' || (p.lang == null && !mcuBoard(partDefOf(p)?.board))) { await drawingsInLanguage(deviceLanguage(p, S.project), { only: inNode }); return; }
  for (const f of (filesState.fileTree || []).filter((x) => VIEW_RE.test(x) && inNode(x))) await syncDrawingHdl(f);
}
