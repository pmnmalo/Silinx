// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's language changed in its Properties (#7192): its part on the bench, and its drawings' code made again in it: a single
// device's every drawing's HDL (the project's language its part's), an FPGA's beside others those of its folder, a microcontroller's
// its drawings' code. One noted change (core/whole-change.js, #11714) in a store with `commitChange`: one a stop leaves halfway is
// settled at the project's next opening. The page's (web/js/device-language-ui.js) and the MCP's edit_circuit. Isomorphic module.
import { BENCH_PATH, mcuBoard } from './bench-doc.js';
import { relInNode } from './bench-layout.js';
import { setNodeProps } from './bench-node.js';
import { normalizeCircuit } from './circuit.js';
import { partDefOf } from './circuit-parts.js';
import { settingsPart } from './device-settings.js';
import { VIEW_RE } from './drawing-kinds.js';
import { drawingsInLanguage, syncDrawing } from './drawing-sync.js';
import { DEFAULT_LANGUAGE, LANGUAGE_FIELDS, deviceLanguage, fieldsLanguage, languageOf, setLanguage } from './preferred-language.js';
import { systemOnBench } from './project-devices.js';
import { allOrNothing } from './take-back.js';
import { asOneChange } from './whole-change.js';

const named = (p) => String(p.label || p.id);

/** The drawings of the bench `m`'s part `id`'s device made again in its language, once the bench is written: the lines that say it. */
export async function drawingsAfterLanguage(P, name, m, id) {
  const p = m.parts.find((x) => x.id.toLowerCase() === String(id).toLowerCase());
  if (!p) return [];
  const node = named(p), pj = await P.readProject(name), inNode = (f) => relInNode(f, node) != null;
  if (settingsPart(m) === p && !systemOnBench(pj)) {
    const lang = fieldsLanguage(p, DEFAULT_LANGUAGE);
    // (the project's its part's, as the stores read it, #7191: said here for a store whose bench is not written yet)
    if (languageOf(pj) !== lang) await P.updateProject(name, (x) => setLanguage(x, lang));
    const r = await drawingsInLanguage(P, name, lang);
    return r.changed.length ? [`its drawings' HDL made again in ${lang}: ${r.changed.join(', ')}`, ...r.messages] : [];
  }
  // (an FPGA's: its own language, or with none (its (default), #7629) the project's; an FPGA by its board, no processor's)
  if (p.lang === 'vhdl' || p.lang === 'verilog' || (p.lang == null && !mcuBoard(partDefOf(p)?.board))) {
    const lang = deviceLanguage(p, pj), r = await drawingsInLanguage(P, name, lang, { only: inNode });
    return r.changed.length ? [`${node}: its drawings' HDL made again in ${lang}: ${r.changed.join(', ')}`, ...r.messages] : [];
  }
  const out = [];
  for (const f of (await P.fileTree(name)).filter((x) => VIEW_RE.test(x) && inNode(x))) out.push(...((await syncDrawing(P, name, f))?.messages ?? []));
  return out;
}

/** What a change of one device's language is in a note: the device's change, its name kept. */
export const languageNote = (node) => ({ op: 'change', from: node, to: node });

/** The language `fields` (lang, vhdlStandard, verilogStandard) of the part `id` set on the project's bench as it is on the disk, its drawings made
 *  again in it, in one noted change (in a store with no `commitChange`, all or nothing): { from, to (the bench's text before and after), lines }; an Error with setNodeProps' refusal, nothing
 *  written. `sources`: its sources written by hand. */
export function changeDeviceLanguage(P, name, id, fields, { sources = null } = {}) {
  const run = async (W) => {
    const from = await W.readFile(name, BENCH_PATH), r = setNodeProps(normalizeCircuit(JSON.parse(from)), id, fields, { sources });
    if (r.error) throw new Error(r.error);
    const to = JSON.stringify(r.model, null, 2);
    await W.writeFile(name, BENCH_PATH, to);
    return { from, to, node: named(r.model.parts.find((p) => p.id === id)), lines: await drawingsAfterLanguage(W, name, r.model, id) };
  };
  return P.commitChange ? asOneChange(P, name, (r) => languageNote(r.node), run) : allOrNothing(P, name, run);
}

// what a language's change may set on its part (core/bench-node.js setNodeProps: a Pico's firmware and Python firmware of the other language too)
const SET = [...LANGUAGE_FIELDS, 'firmware', 'runtime'];

/** The bench's text `from` become `to` by its devices' languages alone: the same change made to any model of that bench, as each step of its
 *  editor's own Undo (web/js/circuit-editor.js rewrite); null when anything else changed. */
export function languageChange(from, to) {
  let was, now;
  try { [was, now] = [from, to].map((t) => normalizeCircuit(JSON.parse(t))); } catch { return null; }
  const bare = (m) => JSON.stringify({ ...m, parts: m.parts.map((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !SET.includes(k)).sort(([a], [b]) => (a < b ? -1 : 1)))) });
  if (bare(was) !== bare(now)) return null;
  const set = new Map();
  for (const [i, p] of now.parts.entries()) {
    const keys = SET.filter((k) => JSON.stringify(p[k]) !== JSON.stringify(was.parts[i][k]));
    if (keys.length) set.set(p.id, keys.map((k) => [k, p[k]]));
  }
  if (!set.size) return null;
  return (m) => ({ ...m, parts: m.parts.map((p) => {
    const out = { ...p };
    for (const [k, v] of set.get(p.id) ?? []) if (v === undefined) delete out[k]; else out[k] = v;
    return out;
  }) });
}
