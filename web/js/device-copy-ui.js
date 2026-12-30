// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device pasted on the bench, in the interface (#11299, core/device-copy.js, the maintainer's decision): a device of its own, with its
// own copies of the original's files in its folder; one command, its Undo the project's (web/js/history.js: the bench and the
// files as they were), the console naming the files. The MCP's edit_circuit's copy does the same. Loaded when a device is pasted.
import { S, flushDoc } from './app.js';
import { api } from './api.js';
import { runAction } from './ui.js';
import { appLog, commandError } from './console.js';
import { pageStore } from './page-store.js';
import { shownSystem } from './design-bench.js';
import { normalizeCircuit } from '/core/circuit.js';
import { pasteParts } from '/core/circuit-edit.js';
import { cablesBack } from '/core/circuit-cut.js';
import { copiedDevices, copyDeviceFiles, boardsAlone } from '/core/device-copy.js';
import { benchChange, benchChangeText } from '/core/bench-shape.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { textTag } from '/core/text-tag.js';

// the project's files now
const filesNow = async () => (await api.project(S.project.name, { asIs: true })).fileTree;
// the paste of `clip` in the circuit `m`, its devices named: { model, ids, wireIds, copies } or { error }
function pasted(m, clip, by, files) {
  const r = pasteParts(m, clip, by), here = m.parts.map((p) => String(p.label || p.id));
  if (r.error) return r;
  const c = copiedDevices(r.model, clip.parts, r.ids, { files, names: (shownSystem()?.system?.nodes ?? []).map((n) => n.id).filter((n) => !here.includes(n)) });
  // (a device cut, that device again: its cables back, #11685)
  const cables = cablesBack(c.model, clip, r.ids);
  return { ...r, model: cables.model, copies: c.copies, cables };
}

/** The clip `clip`, holding devices, pasted, moved by `by`, in the circuit of the document `d` (`path`; `M()` its editor's model now):
 *  { model, ids, wireIds }, the edit left to the editor (a device cut then pasted: that device again; one copied in another
 *  project: its board alone); or { ids, wireIds, done: true } once the devices' files are copied and the circuit written, as
 *  one command; { error } said by the editor; null when it could not be, said. */
export async function pasteDevices(d, path, M, clip, by) {
  const name = S.project.name;
  if (clip.project !== name) return pasteParts(M(), { ...clip, parts: boardsAlone(clip.parts) }, by);
  const files = await filesNow(), first = pasted(M(), clip, by, files);
  if (first.error || !first.copies.length) return first;
  let out = null;
  await runAction(`Paste ${first.copies.map((c) => c.to).join(', ')}`, async () => {
    if (d.dirty && !await flushDoc(d)) return;   // (not saved, said)
    const text = await api.readFile(name, path), r = pasted(normalizeCircuit(JSON.parse(text)), clip, by, await filesNow());
    if (r.error) { commandError('Paste', r.error); return; }
    const change = path === BENCH_PATH ? benchChange(S.project, text, r.model) : null;
    // (written as a command's: the open circuit shown what was written, web/js/docs-written.js; its If-Match kept)
    const P = { ...pageStore(), writeFile: (...a) => api.writeFile(...a) };
    const lines = await copyDeviceFiles(P, name, r.copies, { path, text: JSON.stringify(r.model, null, 2), ifMatch: textTag(text) });
    await (await import('./project.js')).reloadProject();
    for (const x of lines) appLog(...(x.startsWith('WARNING') ? [`${x}.`, 'warn'] : [`Paste: ${x}.`, 'info']));
    if (change) for (const x of benchChangeText(name, change).split('\n')) appLog(x.trim(), 'info');
    out = { ids: r.ids, wireIds: r.wireIds, cables: r.cables, done: true };
  }, { whole: true }).catch((e) => commandError('Paste', e.message));
  return out;
}
