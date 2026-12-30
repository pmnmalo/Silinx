// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a device in the interface (#7604, core/device-change.js, the maintainer's decisions): its row's menu in the Design
// pane and its part's on the bench. A dialog of New Project's fields (Evaluation Development Board, Family, Device, Package,
// Speed, Preferred Language: a board, its variant by its Device; or with none a device on its own chip) and what the
// change does (its interfaces, cables and wires kept, moved or removed; its constraints remapped by its pins' names); then
// one command, its Undo the project's (web/js/history.js), a version kept first (web/js/versions-risky.js 'Change Device'):
// the bench written with the new device where the old one was; a multi-device project's device's constraints remapped (its
// name its old board's default: the new board's, its folder with it), its drawings' HDL in its new language; a single
// device's board, device, toolchain and language as Design Properties sets them (its folder renamed with its board, #7410),
// then its constraints: its steps core/device-change-apply.js's (#7731), as the MCP's change_device's
// (server/mcp-device-change.js). Loaded when used.
import { topGenerics } from '/core/board-constraints.js';
import { S, app, findDoc, flushDoc, moveFolder } from './app.js';
import { aroundFolders } from './files-page.js';
import { pageStore } from './page-store.js';
import { saveProjectJson } from './design.js';
import { api } from './api.js';
import { h, dialog, runAction } from './ui.js';
import { appLog, commandError } from './console.js';
import { t } from './i18n.js';
import { field, select } from './wizards.js';
import { boardOptions, devicePicker } from './device-picker.js';
import { docsState } from './state-docs.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { projectLib } from './top-sources.js';
import { benchNow } from './bench-now.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { systemOnBench } from '/core/project-devices.js';
import { partDefOf } from '/core/circuit-parts.js';
import { elaborate } from '/core/compile.js';
import { LANGUAGES, languageName, languageOf, setLanguage } from '/core/preferred-language.js';
import { deviceLabel } from '/packages/silinx-fpga/src/parts.js';
import * as C from '/core/device-change.js';

const tree = () => filesState.fileTree || [];
const log = (line) => appLog(line.replace(/^WARNING: /, ''), /^WARNING: /.test(line) ? 'warn' : 'info');
const named = (p) => String(p.label || p.id);
// a single device's language its project's (#7191), a multi-device project's device's its part's
const wasLang = () => (systemOnBench(S.project) ? null : languageOf(S.project));

// the top module `top`'s ports, as I/O Pin Planning reads them, and its generics' names (#8481): { ports, generics }; null
// when it does not elaborate
function portsOf(top) {
  const d = top ? elaborate(projectLib(), top) : null;
  return d?.top ? { ports: d.top.ports.map((p) => { const w = p.sig.t, bus = w.w > 1 || (w.kind === 'logic' && !w.scalar); return { name: p.name, dir: p.dir, width: w.w, msb: bus ? w.left : null, lsb: bus ? w.right : null, bus }; }), generics: topGenerics(d.top) } : null;
}

/** What the interface does its own way of a change (core/device-change-apply.js, #7731): its lines in the console as they
 *  come, its module's ports the open project's, a folder moved with its documents, a single device's target as Design
 *  Properties sets it, its drawings' HDL made again where the user works; its own chip's pins said by the change. */
const uiHooks = () => ({
  say: (...l) => l.forEach(log),
  ports(top, label) {
    const q = portsOf(top);
    return top && q ? q : { line: `WARNING: ${label}: its constraints not written: ${top ? `the ports of ${top} cannot be read` : 'no top module'} (I/O Pin Planning)` };
  },
  async moveFolder(from, to) { if (tree().some((f) => f.startsWith(`${from}/`))) await moveFolder(from, to, { whole: true }); return []; },
  async afterLanguage(model, id) { await (await import('./project.js')).reloadProject(); await (await import('./device-language-ui.js')).afterLanguage(model, id, false); return []; },
  setSingle, chipLine: true,
});

/** The change `op` (core/device-change-apply.js's changeNode, changeSingle, changeProcessor) of the part `p` of the bench `m` as `r`, in the page: one noted change
 *  (#11713), its device's folder's open documents saved and closed before and opened again where they are; in a project shared live, step by step. */
export async function changeOnPage(op, m, p, r) {
  const A = await import('/core/device-change-apply.js'), name = S.project.name, P = pageStore();
  if (!P.commitChange) return A[op](P, name, m, p, r, uiHooks());
  const ui = uiHooks(), dir = named(p), moves = [[dir, dir]];   // (where its folder goes, known once the change is worked out)
  // (a lone device's: its language is every drawing's, the Library's too: the documents of the other folders as its own)
  if (op === 'changeSingle') for (const d of docsState.docs) { const at = d.path?.includes('/') && d.path.split('/')[0]; if (at && !moves.some(([a]) => a === at)) moves.push([at, at]); }
  const { setTarget } = await import('/core/design-target.js');
  return aroundFolders(moves, async () => {
    const out = await A.changeNoted(A[op], P, name, m, p, r, (W) => ({ say: ui.say, ports: ui.ports, ...A.storeHooks(W, name), setSingle: (x) => setTarget(W, name, x, { standalone: api.standalone }), chipLine: true }));
    moves[0][1] = out.device;
  }, { asIs: true });
}

// in a project shared live, step by step: a single device's target and language as Design Properties sets them (`r` changedBenchPart's): its board or device,
// toolchain and language, its drawings' HDL, its folder with its board, its top's generics; said as it goes
async function setSingle(r) {
  const pj = S.project, before = structuredClone(pj), tg = r.target;
  if (!r.same) {
    Object.assign(pj, (await import('/core/design-target.js')).targetFields(pj, tg, { standalone: api.standalone }));
  }
  if (r.lang) setLanguage(pj, r.lang);
  await saveProjectJson();
  if (r.lang) {
    const n = (await (await import('./drawings-lang.js')).drawingsInLanguage(r.lang)).length;
    appLog(`Preferred Language: ${languageName(r.lang)}${n ? ` (${n} drawing(s) now in it, their HDL made again in it)` : ''}.`, 'info');
  }
  if (r.same) return [];
  await (await import('./device-change.js')).folderWithBoard(before, { whole: true });
  await (await import('./project.js')).reloadProject();
  appLog(`Device set to ${deviceLabel(S.project.device)}${tg.board ? ` (board ${tg.board.id})` : ''}.`, 'info');
  // (its clock and its inputs' levels the defaults of its top's generics, #3710, as Design Properties does)
  const board = app.projectBoard();
  if (board && await (await import('./board-top.js')).boardTop(S.project, board, app.log)) await (await import('./project.js')).reloadProject();
  return [];
}

/** The Change… dialog of the bench's part `p` (in the bench `m`), New Project's fields: { target, lang }, or null. */
async function choose(m, p, example) {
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
    const lines = r.error ? [r.error] : [...r.lines.filter((l) => !/ now, where it was$/.test(l) && !(example && r.target.board && r.wireLines.includes(l))), ...(r.same || !r.target.board ? [] : [`its constraints remapped onto the ${r.target.part.title}'s pins by their names, the others by Auto-assign from Board`])];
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

/** The change of the device `label` run by `fn` as one command, its Undo the project's; one that fails is taken back at once,
 *  said (#9369, web/js/history.js `whole`). */
export async function changeWhole(label, fn) {
  try {
    await (await import('./docs-written.js')).saveStimuli();   // (it may rename the device in them, #10016)
    await runAction(`Change Device ${label}`, fn, { whole: true });
  } catch (e) { commandError('Change Device', e.message); }
}

/** The bench's part `id` (the Circuit editor `ed` of bench.circ.json) changed for another device (#7604): an FPGA's here, a
 *  processor board's by web/js/device-change-mcu-ui.js. */
export async function changeDevicePart(ed, id) {
  const d = findDoc(`circ:${BENCH_PATH}`);
  if (d?.dirty && !await flushDoc(d)) return;   // (not saved, said)
  const m = ed.getModel(), p = m.parts?.find((x) => x.id === id);
  // (a processor board's: its own dialog, #7604's second part)
  const M = await import('/core/device-change-mcu.js');
  if (S.project && M.isProcessorDevice(p)) { await (await import('./device-change-mcu-ui.js')).changeProcessorPart(ed, p); return; }
  if (!S.project || !C.isFpgaDevice(p)) return;
  // (an example's bench as New Project made it, #10324: made again for another board, its wires not said lost)
  const example = await (await import('/core/board-example-bench.js')).exampleBenchOf(pageStore(), S.project.name);
  const chosen = await choose(m, p, example);
  if (!chosen) return;
  await changeWhole(named(p), async () => {
    const now = (await benchNow([p])).model, r = C.changedBenchPart(now, id, chosen.target, { lang: chosen.lang, wasLang: wasLang() });
    if (r.error) { commandError('Change Device', r.error); return; }
    // (its steps core/device-change-apply.js's, the MCP's change_device's too, #7731)
    const part = now.parts.find((x) => x.id === id);
    await changeOnPage(systemOnBench(S.project) ? 'changeNode' : 'changeSingle', now, part, r);
    await (await import('./project.js')).reloadProject();
  });
}

/** The Design pane's row's Change… of the device `node` (a System's node; a single device's: none): its part on the bench. */
export async function changeDevice(node) {
  const { openCircuit } = await import('./drawings.js');
  await openCircuit(BENCH_PATH);
  const ed = findDoc(`circ:${BENCH_PATH}`)?.circuitEditor;
  const { isProcessorDevice } = await import('/core/device-change-mcu.js');
  const p = ed?.getModel().parts?.find((x) => (C.isFpgaDevice(x) || isProcessorDevice(x)) && (!systemOnBench(S.project) || named(x) === node?.id));
  if (p) await changeDevicePart(ed, p.id);
}
