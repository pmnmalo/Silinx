// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's language changed in its Properties, on the bench (#7192, the project model #7189's phase 4): its node's
// sources written by hand checked first (core/bench-node.js setNodeProps, a language they cannot run in refused, named),
// then its drawings' code made again in it, as the MCP's edit_circuit does (server/mcp-circuit.js): a single device's
// every drawing's HDL in the project's language (its part's), a multi-device project's FPGA node's those of its folder,
// a microcontroller's its drawings' code. Loaded on first use.
import { S, findDoc } from './app.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { saveProjectJson } from './design.js';
import { drawingsInLanguage } from './drawings-lang.js';
import { syncDrawingHdl } from './drawings.js';
import { nodeSources, setNodeProps } from '/core/bench-node.js';
import { settingsPart } from '/core/device-settings.js';
import { relInNode } from '/core/bench-layout.js';
import { systemOnBench } from '/core/project-devices.js';
import { VIEW_RE } from '/core/view-hdl.js';
import { BENCH_PATH, mcuBoard } from '/core/bench-doc.js';
import { partDefOf } from '/core/circuit-parts.js';
import { deviceLanguage, fieldsLanguage, setLanguage } from '/core/preferred-language.js';
import { changeDeviceLanguage, languageChange } from '/core/device-language.js';
import { saveAll } from './processes.js';
import { pageStore, serialDrawings } from './page-store.js';
import { reloadProject } from './project.js';
import { runAction } from './ui.js';
import { appLog, commandError } from './console.js';

/** The sources written by hand of the bench `m`'s part `id`'s node: its folder's, but the drawings' HDL Silinx makes. */
export const uiNodeSources = (m, id) => nodeSources(m, id, filesState.fileTree || [], new Set(Object.keys(designState.hdlToSch || {})));

/** The language `fields` of the part `id` of the project's open bench set as one command (#11714, core/device-language.js): the bench's edits saved
 *  first, then the bench and its drawings' files written in one noted change, one Undo of the project putting both back; the bench stays open,
 *  each step of its own Undo with the new language. { error } when refused, nothing written; null where it is not such a command (a circuit's
 *  board; a project shared live, whose changes are written one by one): the caller's as before. */
export async function languageCommand(id, fields) {
  const P = pageStore(), doc = findDoc(`circ:${BENCH_PATH}`), ed = doc?.circuitEditor;
  if (!P.commitChange || !doc?.rewritten) return null;
  const name = S.project.name, sources = () => uiNodeSources(ed.getModel(), id);
  const checked = setNodeProps(ed.getModel(), id, fields, { sources: sources() });
  if (checked.error) return { error: checked.error };
  if (!await saveAll()) return {};   // (said by it)
  if (S.project?.name !== name) return {};
  await runAction('Change Language', async () => {
    try {
      let r = null;
      // (in the bench's saves' turn; nothing in it awaits a reload)
      await doc.rewritten(async () => {
        r = await serialDrawings(() => changeDeviceLanguage(P, name, id, fields, { sources: sources() }));
        return { from: r.from, to: r.to, change: languageChange(r.from, r.to) ?? ((m) => m) };
      });
      for (const l of r.lines) appLog(l, /^ERROR/.test(l) ? 'err' : /^WARNING/.test(l) ? 'warn' : 'info');
    } catch (e) { commandError('Change Language', e.message); }
    if (S.project?.name === name) await reloadProject(false);
  });
  return {};
}

/** The bench `m`'s part `id`'s device once its language changed (`own`: the bench the project's): its drawings' code made
 *  again in it. */
export async function afterLanguage(m, id, own) {
  const p = m.parts.find((x) => x.id === id);
  if (!p || !S.project) return;
  const lang = fieldsLanguage(p, 'vhdl-93');
  // (a single device's: the project's language its part's, as the stores read it, #7191)
  if (own && settingsPart(m) === p && !systemOnBench(S.project)) {
    setLanguage(S.project, lang);   // (its HDL and its standards, SystemVerilog's too, #8034)
    await saveProjectJson();
    await drawingsInLanguage(lang);
    return;
  }
  const node = String(p.label || p.id), inNode = (f) => relInNode(f, node) != null;
  // (an FPGA's: its own language, or with none (its (default), #7629) the project's)
  if (p.lang === 'vhdl' || p.lang === 'verilog' || (p.lang == null && !mcuBoard(partDefOf(p)?.board))) { await drawingsInLanguage(deviceLanguage(p, S.project), { only: inNode }); return; }
  for (const f of (filesState.fileTree || []).filter((x) => VIEW_RE.test(x) && inNode(x))) await syncDrawingHdl(f);
}
