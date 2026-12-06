// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a device in the interface (#7604, core/device-change.js, the maintainer's decisions): its row's menu in the Design
// pane and its part's on the bench. A dialog of New Project's fields (Evaluation Development Board, Family, Device, Package,
// Speed, Preferred Language: a board, its variant by its Device; or with none a device on its own chip) and what the
// change does (its interfaces, cables and wires kept, moved or removed; its constraints remapped by its pins' names); then
// one command, its Undo the project's (web/js/history.js), a version kept first (web/js/versions-risky.js 'Change Device'):
// the bench written with the new device where the old one was; a multi-device project's device's constraints remapped (its
// name its old board's default: the new board's, its folder with it), its drawings' HDL in its new language; a single
// device's board, device, toolchain and language as Design Properties sets them (its folder renamed with its board, #7410),
// then its constraints. The MCP's change_device the same (server/mcp-device-change.js). Loaded when used.
import { S, app, findDoc, flushDoc, moveFolder } from './app.js';
import { saveProjectJson } from './design.js';
import { api } from './api.js';
import { h, dialog, runAction } from './ui.js';
import { appLog, commandError } from './console.js';
import { t } from './i18n.js';
import { field, select } from './wizards.js';
import { boardOptions, devicePicker } from './device-picker.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { BENCH_PATH } from '/core/system-doc.js';
import { isSystemProject } from '/core/project-kind.js';
import { partDefOf } from '/core/circuit-parts.js';
import { elaborate } from '/core/compile.js';
import { deviceDir, deviceSub } from '/core/import-source.js';
import { toolchainsFor } from '/core/family-profile.js';
import { LANGUAGES, languageName, languageOf, setLanguage } from '/core/preferred-language.js';
import { constraintsExtOf, deviceLabel } from '/packages/silinx-fpga/src/parts.js';
import { nodeConstraintsPath } from '/core/system-constraints.js';
import { renameNode } from '/core/bench-node.js';
import * as C from '/core/device-change.js';

const tree = () => filesState.fileTree || [];
const log = (line) => appLog(line.replace(/^WARNING: /, ''), /^WARNING: /.test(line) ? 'warn' : 'info');
const named = (p) => String(p.label || p.id);
// a single device's language its project's (#7191), a multi-device project's device's its part's
const wasLang = () => (isSystemProject(S.project) ? null : languageOf(S.project));

// the top module `top`'s ports, as I/O Pin Planning reads them; null when it does not elaborate
function portsOf(top) {
  const d = top ? elaborate(designState.lib, top) : null;
  return d?.top ? d.top.ports.map((p) => { const w = p.sig.t, bus = w.w > 1 || (w.kind === 'logic' && !w.scalar); return { name: p.name, dir: p.dir, width: w.w, msb: bus ? w.left : null, lsb: bus ? w.right : null, bus }; }) : null;
}

// its constraints after the change (`r` changedBenchPart's), at `path`: remapped onto its new board, said; its language
// alone changed, none; a device on its own chip, kept, its pins to check
async function writeConstraints(r, { text, fromDevice, from, top, path, oldPath, label }) {
  if (r.same) return;
  if (!r.target.board) { if (text != null) log(C.chipConstraintsLine(label, oldPath, path, r.target.device)); return; }
  const ports = portsOf(top);
  if (!top || !ports) { appLog(`WARNING: ${label}: its constraints not written: ${top ? `the ports of ${top} cannot be read` : 'no top module'} (I/O Pin Planning)`, 'warn'); return; }
  const c = C.remapConstraints({ text, fromDevice, from, to: r.target.board, connectors: r.interfaces.connectors, top, ports });
  await api.writeFile(S.project.name, path, c.text);
  for (const l of C.constraintsLines(label, path, c, r.target.board.name)) log(l);
  if (text != null && oldPath !== path) appLog(`${label}: ${oldPath} kept, no longer its constraints file`, 'info');
}

// the board a part is on now, resolved (null: a device's own chip)
const boardOf = (p) => (C.partBoard(p) ? C.resolveTarget({ board: C.partBoard(p), variant: p.variant ?? null }).board : null);

// a multi-device project's device changed (`r` changedBenchPart's)
async function changeNode(p, r) {
  const label = named(p), m = r.model;
  const ids = m.parts.filter((x) => x.id !== p.id).map(named), roots = tree().map((f) => f.split('/')[0]);
  const to = C.followName(label, C.partBoard(p), r.target.board?.id ?? r.target.device.part, [...ids, ...roots]);
  const model = to === label ? m : renameNode(m, p.id, to).model ?? m;
  const oldPath = nodeConstraintsPath({ id: label, kind: 'fpga', board: C.partBoard(p), variant: p.variant, module: p.module, constraints: p.constraints });
  const text = tree().includes(oldPath) ? await api.readFile(S.project.name, oldPath) : null;
  await api.writeFile(S.project.name, BENCH_PATH, JSON.stringify(model, null, 2));
  if (to !== label && tree().some((f) => f.startsWith(`${label}/`))) await moveFolder(label, to);
  const now = model.parts.find((x) => x.id === p.id), at = (f) => (to !== label && f.startsWith(`${label}/`) ? to + f.slice(label.length) : f);
  const from = boardOf(p);
  await writeConstraints(r, { text, fromDevice: from?.device ?? null, from, top: now.module, path: at(C.constraintsFor(now.constraints ?? oldPath, r.target.device)), oldPath: at(oldPath), label: to });
  // (its drawings' HDL in its new language, as its Properties' language does, #7192)
  if (r.lang) { await (await import('./project.js')).reloadProject(); await (await import('./device-language-ui.js')).afterLanguage(model, p.id, false); }
}

// a single device's changed: its board or device, toolchain and language as Design Properties sets them, its folder with
// its board
async function changeSingle(p, r) {
  const pj = S.project, before = structuredClone(pj), tg = r.target;
  const text = pj.constraints && tree().includes(pj.constraints) ? await api.readFile(pj.name, pj.constraints) : null;
  const from = boardOf(p), fromDevice = pj.device;
  // (its part's language the project's, #7191: set below, with its drawings' HDL)
  await api.writeFile(pj.name, BENCH_PATH, JSON.stringify(C.withOldLanguage(r), null, 2));
  if (!r.same) {
    const tc = toolchainsFor(tg.device, { standalone: api.standalone });
    Object.assign(pj, { board: tg.board?.id ?? null, device: tg.device, synthTool: tc.only ?? (tc.ids.includes(pj.synthTool) ? pj.synthTool : tc.ids[0]) });
    if (pj.constraints) pj.constraints = C.constraintsFor(pj.constraints, tg.device);
  }
  if (r.lang) setLanguage(pj, r.lang);
  await saveProjectJson();
  if (r.lang) {
    const n = (await (await import('./drawings-lang.js')).drawingsInLanguage(r.lang)).length;
    appLog(`Preferred Language: ${languageName(r.lang)}${n ? ` (${n} drawing(s) now in it, their HDL made again in it)` : ''}.`, 'info');
  }
  if (r.same) return;
  await (await import('./device-change.js')).folderWithBoard(before);
  await (await import('./project.js')).reloadProject();
  appLog(`Device set to ${deviceLabel(S.project.device)}${tg.board ? ` (board ${tg.board.id})` : ''}.`, 'info');
  // (its clock and its inputs' levels the defaults of its top's generics, #3710, as Design Properties does)
  const board = app.projectBoard();
  if (board && await (await import('./board-top.js')).boardTop(S.project, board, app.log)) await (await import('./project.js')).reloadProject();
  const now = S.project, path = now.constraints || `${deviceSub(now, 'constraints')}/top${constraintsExtOf(now.device)}`, label = deviceDir(now) ?? named(p);
  const oldPath = before.constraints ? C.movedPath(before.constraints, deviceDir(before), deviceDir(now)) : path;
  await writeConstraints(r, { text, fromDevice, from, top: now.top, path, oldPath, label });
  if (tg.board && !now.constraints && now.top) { now.constraints = path; await saveProjectJson(); }
}

/** The Change… dialog of the bench's part `p` (in the bench `m`), New Project's fields: { target, lang }, or null. */
async function choose(m, p) {
  const db = S.devices || (S.devices = await api.devices().catch(() => null));
  if (!db) { commandError('Change Device', 'The device database could not be loaded (is the Silinx server running?).'); return null; }
  const own = C.ownTarget(p), now = C.resolveTarget(own), lang0 = C.partLanguage(p, wasLang());
  const boardSel = select(boardOptions(db), own.board ?? ''), dp = devicePicker(db, now.device ?? db.boards[0]?.device), lang = select(LANGUAGES, lang0);
  const variants = () => db.boards.find((b) => b.id === boardSel.value)?.variants ?? [];
  // (a board's device its own, but a board of variants': its Device says which, #7604)
  const lock = () => { dp.disable(!!boardSel.value); if (variants().length > 1) dp.partSel.disabled = false; };
  const target = () => (boardSel.value ? { board: boardSel.value, part: dp.value().part } : { device: dp.value() });
  const said = h('ul', { class: 'chg-lines' });
  const preview = () => {
    const r = C.changedBenchPart(m, p.id, target(), { lang: lang.value, wasLang: wasLang() });
    const lines = r.error ? [r.error] : [...r.lines.filter((l) => !/ now, where it was$/.test(l)), ...(r.same || !r.target.board ? [] : [`its constraints remapped onto the ${r.target.part.title}'s pins by their names, the others by Auto-assign from Board`])];
    said.replaceChildren(...lines.map((l) => h('li', {}, t(l.replace(/^WARNING: /, '')))));   // (in the page's language as they change)
  };
  boardSel.addEventListener('change', () => {
    const b = db.boards.find((x) => x.id === boardSel.value);
    if (b) dp.set(b.device);
    lock();
    preview();
  });
  for (const el of [dp.famSel, dp.partSel, dp.pkgSel, dp.spdSel, lang]) el.addEventListener('change', () => preview());
  lock();
  preview();
  const ok = await dialog({
    title: 'Change Device', width: 560, className: 'device-change-board',
    body: h('div', {}, h('p', {}, `${named(p)}, its ${partDefOf(p)?.title ?? p.type}, becomes:`),
      h('div', { class: 'form-grid' }, ...field('Evaluation Development Board:', boardSel), ...field('Family:', dp.famSel), ...field('Device:', dp.partSel),
        ...field('Package:', dp.pkgSel), ...field('Speed:', dp.spdSel), ...field('Preferred Language:', lang)),
      h('p', {}, 'What changes:'), said, h('p', {}, 'A version of the project is kept first; one Undo brings it back.')),
    buttons: [{ label: 'Change', value: true, primary: true }, { label: 'Cancel', value: null }],
  });
  return ok ? { target: target(), lang: lang.value } : null;
}

/** The bench's part `id` (the Circuit editor `ed` of bench.circ.json) changed for another device (#7604): an FPGA's here, a
 *  processor board's by web/js/device-change-mcu-ui.js. */
export async function changeDevicePart(ed, id) {
  const d = findDoc(`circ:${BENCH_PATH}`);
  if (d?.dirty) await flushDoc(d);
  const m = ed.getModel(), p = m.parts?.find((x) => x.id === id);
  // (a processor board's: its own dialog, #7604's second part)
  const M = await import('/core/device-change-mcu.js');
  if (S.project && M.isProcessorDevice(p)) { await (await import('./device-change-mcu-ui.js')).changeProcessorPart(ed, p); return; }
  if (!S.project || !C.isFpgaDevice(p)) return;
  const chosen = await choose(m, p);
  if (!chosen) return;
  await runAction(`Change Device ${named(p)}`, async () => {
    const r = C.changedBenchPart(ed.getModel(), id, chosen.target, { lang: chosen.lang, wasLang: wasLang() });
    if (r.error) { commandError('Change Device', r.error); return; }
    for (const l of isSystemProject(S.project) ? r.lines : r.lines.filter((x) => !/: its language .+ now$/.test(x))) log(l);
    await (isSystemProject(S.project) ? changeNode(p, r) : changeSingle(p, r));
    await (await import('./project.js')).reloadProject();
  });
}

/** The Design pane's row's Change… of the device `node` (a System's node; a single device's: none): its part on the bench. */
export async function changeDevice(node) {
  const { openCircuit } = await import('./drawings.js');
  await openCircuit(BENCH_PATH);
  const ed = findDoc(`circ:${BENCH_PATH}`)?.circuitEditor;
  const { isProcessorDevice } = await import('/core/device-change-mcu.js');
  const p = ed?.getModel().parts?.find((x) => (C.isFpgaDevice(x) || isProcessorDevice(x)) && (!isSystemProject(S.project) || named(x) === node?.id));
  if (p) await changeDevicePart(ed, p.id);
}
