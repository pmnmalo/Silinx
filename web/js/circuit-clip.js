// The circuit editor's Cut, Copy and Paste (#4066, core/circuit-edit.js copyParts and pasteParts, the MCP server's
// edit_circuit copy's): the selected part (a breadboard with the parts on it and the wires between them) on the app's
// clipboard (web/js/clipboard.js, kind 'circuit'), pasted 2 steps right and down, again further each time, new ids
// given; another circuit's copy pasted where it was there.
import { copyParts, pasteParts } from '/core/circuit-edit.js';
import { cutItems, cablesBack, cablesBackLines } from '/core/circuit-cut.js';
import { holdsDevice } from '/core/device-copy.js';
import { copyItems } from '/core/circuit-group.js';
import { writeClip, readClip, hasClip, pasteFromKey } from './clipboard.js';

/** { copy(cut), paste(clip), pasteKey(), has() } of mountCircuitEditor (M(), sel(), items(): its current values, its
 *  selection's first item and all of them, #7518; select(first, rest); project(): the open project's name; pasteDevices(M, clip, by): the
 *  bench's paste, web/js/device-copy-ui.js, null in a circuit that holds no device; status(text, warning): a line of the console). */
export function mountCircuitClip({ M, sel, items = () => (sel() ? [sel()] : []), select, readOnly, applyEdit, status, refusal = () => null, project = () => null, pasteDevices = null }) {
  let pasteN = 0, pasteText = null;
  function copy(cut = false) {
    const s = sel(), all = items();
    // (several items, #7518: each part with what it carries, the selected wires and those between them)
    if (all.length < 2 && s?.kind !== 'part') return;
    const c = all.length > 1 ? copyItems(M(), all.map((x) => x.id)) : copyParts(M(), s.id);
    if (c.error) return;
    // (cut: what was copied deleted, in one edit; a device's cables with it, kept for its paste, #11685)
    const out = cut && !readOnly ? cutItems(M(), c) : null, kept = out?.clip ?? c;
    const data = { from: M().name, project: project(), ...kept, ...(all.length > 1 ? { group: true } : {}) };
    writeClip('circuit', data);
    pasteText = JSON.stringify(data); pasteN = 0;
    if (!out) return;
    select(null);
    if (applyEdit({ model: out.model }, null) && out.text) status(out.text);
  }
  async function paste(clip) {
    if (readOnly) return;
    clip ??= await readClip('circuit');
    if (!Array.isArray(clip?.parts) || !clip.parts.length) return;
    // (a board, a shield or an instrument where this circuit holds none, #6809: refused as the Parts panel's)
    const why = clip.parts.map((p) => refusal(p.type)).find(Boolean);
    if (why) { applyEdit({ error: why }, null); return; }
    const t = JSON.stringify(clip);
    if (t !== pasteText) { pasteText = t; pasteN = clip.from === M().name ? 0 : -1; }
    const d = 2 * ++pasteN;
    // (on the bench, a device pasted with its own copies of its original's files, #11299: written as a command, `done`)
    const r = pasteDevices && holdsDevice(clip.parts) ? await pasteDevices(M, clip, [d, d]) : pasteParts(M(), clip, [d, d]);
    if (!r) return;
    // (a device cut, that device again: its cables back, #11685; of this project, its names')
    if (!r.error && !r.cables && clip.project === project()) { r.cables = cablesBack(r.model, clip, r.ids); r.model = r.cables.model; }
    // (its first part selected; a selection's copy, #7518: all it pasted, its parts and its wires, dragged on together)
    const got = [...(r.ids ?? []).map((id) => ({ kind: 'part', id })), ...(r.wireIds ?? []).map((id) => ({ kind: 'wire', id }))].slice(0, clip.group ? undefined : 1);
    if (!r.error && got.length) select(got[0], got.slice(1));
    if (!r.done && !applyEdit(r, null)) return;
    for (const x of r.cables ? cablesBackLines(r.cables) : []) status(x.text, x.warn);
  }
  return { copy, paste, pasteKey: () => pasteFromKey('circuit', paste), has: () => hasClip('circuit') };
}
