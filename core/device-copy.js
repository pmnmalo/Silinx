// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device copied on the bench (#11299, the maintainer's decision): a device of its own, with its own copies of the original's
// files in its own folder: its sources, its test benches, its constraints, its program. Nothing of the copy names a file of the
// original's folder, so that no command on one writes the other's. The Library's modules stay shared, as any device's; what was
// built is not copied (the original's build/), but built again. The Circuit editor's Copy and Paste (web/js/device-copy-ui.js) and the MCP's
// edit_circuit's copy (server/mcp-circuit.js). Isomorphic module.
import { partDefOf } from './circuit-parts.js';
import { partNodeKind, NODE_PROPS } from './bench-doc.js';
import { RESERVED_NAMES, inLibrary, relInNode } from './bench-layout.js';
import { relinked } from './file-moves.js';
import { allOrNothing } from './take-back.js';
import { asOneChange } from './whole-change.js';
import { changedMeanwhile, textTag } from './text-tag.js';

const lc = (s) => String(s ?? '').toLowerCase();
const nameOf = (p) => String(p.label || p.id);
const kindOf = (p) => partNodeKind(p, partDefOf(p));
// (a Terminal, a broker: no files)
const hasFiles = (p) => ['fpga', 'mcu'].includes(kindOf(p));
// every text of the value `v` (a setting, its fields) given to `fn`
const texts = (v, fn) => (typeof v === 'string' ? fn(v) : Array.isArray(v) ? v.map((x) => texts(x, fn)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, texts(x, fn)])) : v);

/** Whether one of the parts copied is a device with files. */
export const holdsDevice = (parts) => (parts ?? []).some(hasFiles);

/** The parts copied in another project: its devices' boards alone, with what is no file of that project's nor names one. */
export const boardsAlone = (parts) => parts.map((p) => {
  if (!hasFiles(p)) return p;
  const out = { ...p };
  for (const k of NODE_PROPS[kindOf(p)]) if (['module', 'modules', 'usb'].includes(k) || (typeof p[k] === 'string' && p[k].includes('/'))) delete out[k];
  return out;
});

/**
 * The devices among the parts pasted in the circuit `m`: `parts` those copied, `ids` their copies' ids in it, in the same order
 * (core/circuit-edit.js pasteParts). `files` the project's paths, `names` its other devices' names (those of its other circuits). Returns { model, copies: [{ id
 * (the copy's part), from (the original's name, its folder), to (its own), extra: [{ from, to }] (files it names outside both folders) }] }: each copy named on its part by a name no device nor folder has, its
 * settings' paths in its folder. A part pasted under its own name (cut, then pasted) is that device again: as it is.
 */
export function copiedDevices(m, parts, ids, { files = [], names = [] } = {}) {
  const copies = [], roots = new Set([...files.filter((f) => f.includes('/')).map((f) => lc(f.split('/')[0])), ...names.map(lc), ...RESERVED_NAMES]);
  let out = m;
  parts.forEach((old, k) => {
    const p = out.parts.find((x) => x.id === ids[k]);
    if (!p || !hasFiles(p)) return;
    const was = nameOf(old), under = (n) => files.some((f) => f.startsWith(`${n}/`));
    // (the original renamed since it was copied: its folder now)
    const live = out.parts.find((x) => x.id === old.id && x.type === old.type && !ids.includes(x.id)), from = live && !under(was) && under(nameOf(live)) ? nameOf(live) : was;
    if (nameOf(p) === from) return;
    const taken = new Set([...roots, ...out.parts.filter((x) => x !== p).map((x) => lc(nameOf(x)))]);
    // (its label when it kept one; else the original's name with the next free number: basys2_2, basys2_3)
    let to = p.label ? String(p.label) : from;
    for (let i = 2; lc(to) === lc(from) || taken.has(lc(to)); i++) to = `${from.replace(/_\d+$/, '')}_${i}`;
    const extra = [];
    const path = (v) => {
      if (v.startsWith(`${was}/`)) return to + v.slice(was.length);
      if (v.startsWith('build/')) return `${to}/${v}`;   // (what was built: built again, in its own folder)
      // (a file outside its folder, a project of before's constraints/top.ucf: a copy of its own too)
      if (!files.includes(v) || inLibrary(v)) return v;
      const own = `${to}/${/^(constraints|src|sim|ps)\//.test(v) ? v : v.split('/').pop()}`;
      if (!extra.some((x) => x.from === v)) extra.push({ from: v, to: own });
      return own;
    };
    const settings = Object.fromEntries(NODE_PROPS[kindOf(p)].filter((x) => p[x] != null && x !== 'module' && x !== 'modules').map((x) => [x, texts(p[x], path)]));
    // (its board is another one: not the original's serial number)
    if (settings.usb?.serial) { const { serial: _, ...usb } = settings.usb; settings.usb = Object.keys(usb).length ? usb : undefined; }
    out = { ...out, parts: out.parts.map((x) => (x === p ? { ...x, ...settings, label: to } : x)) };
    copies.push({ id: p.id, from, to, extra, ...(p.module ? { module: p.module } : {}) });
  });
  return { model: out, copies };
}

/** The files the copy `c` (copiedDevices') gets, of the project's `files`: [{ from, to }]: the original's folder's, but what was built. */
export const copiedFiles = (files, { from, to, extra = [] }) => [
  ...files.map((f) => [f, relInNode(f, from)]).filter(([, r]) => r != null && !/^build\//i.test(r)).map(([f, r]) => ({ from: f, to: `${to}/${r}` })), ...extra];

/** What a change that copies the devices `copies` ([{ from, to }]) is, for its note (core/whole-change.js), or null: none is. */
export const copyNote = (copies) => (copies.length ? { op: 'copy', from: copies.map((c) => c.from).join(', '), to: copies.map((c) => c.to).join(', ') } : null);

// the file `from` as its copy has it: its text, or its bytes when they are no text a note may hold (a program built elsewhere, a text in
// another encoding), a drawing linked to its own HDL file
async function copyOf(W, name, from, c) {
  const text = await W.readFile(name, from), own = typeof text === 'string' ? relinked(from, text, [{ from: c.from, to: c.to }]) : null;
  if (own !== null) return own;
  const bytes = await W.readFileBytes?.(name, from).catch(() => null) ?? null;
  if (bytes === null) return text;
  const same = typeof text === 'string' ? new TextEncoder().encode(text) : null, b = new Uint8Array(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength);
  return same?.length === b.length && same.every((x, i) => x === b[i]) ? text : bytes;
}

/** The files of the devices copied (`copies`) written in the project `name` of the store `P` (the server's or the page's), all or none, one
 *  noted change in a store with `commitChange` (core/whole-change.js, #11716; files that are no text are written step by step, not noted):
 *  each in the project as its original is (its role, its language, one out of the project out of it), a drawing linked to its own HDL
 *  file; the bench that holds them written with them (`bench`: { path, text, ifMatch }), so that a bench not written leaves no files of
 *  no device. The lines said; one names a top module the original has out of its folder (the bench's, a project saved so), which
 *  is not copied. */
export async function copyDeviceFiles(P, name, copies, bench = null) {
  const lines = [];
  if (!copies.length && !bench) return lines;
  const run = async (W) => {
    const had = bench?.ifMatch ? await W.readFile(name, bench.path) : null, changed = bench?.ifMatch ? changedMeanwhile(bench.path, had, bench.ifMatch) : null;
    if (changed) throw Object.assign(new Error(changed), { status: 412, tag: textTag(had) });
    // (before the first write: a folder of a copy's name on the disk already, its case aside, a device's taken off the bench, or
    // another copy's: its files never written over)
    const there = new Set((await W.fileTree(name)).filter((f) => f.includes('/')).map((f) => lc(f.split('/')[0])));
    for (const { to } of copies) { if (there.has(lc(to))) throw new Error(`${to}/ exists already in the project: name the device otherwise`); there.add(lc(to)); }
    const all = [];
    for (const c of copies) {
      const tree = await W.fileTree(name), list = copiedFiles(tree, c).filter((x) => tree.includes(x.from));
      for (const { from, to } of list) {
        await W.writeFile(name, to, await copyOf(W, name, from, c));
      }
      all.push(...list);
      lines.push(list.length ? `${c.to}: a copy of ${c.from}, its files its own: ${list.map((x) => x.to).join(', ')}` : `${c.to}: a copy of ${c.from}, which has no files`);
    }
    const { projectModules } = copies.some((c) => c.module) && W.readSources ? await import('./rename-module.js') : {}, mods = projectModules ? await projectModules(W, name, { all: true }) : [];
    for (const c of copies.filter((x) => x.module)) {
      const at = mods.filter((m) => lc(m.name) === lc(c.module) && !inLibrary(m.file)).map((m) => m.file);
      if (at.length && !at.some((f) => relInNode(f, c.from) != null)) lines.push(`WARNING: ${c.to}: its top module ${c.module} is not copied: ${at[0]} is out of ${c.from}'s folder`);
    }
    if (all.length) await W.updateProject(name, (pj) => entriesCopied(pj, all));
    if (bench) await W.writeFile(name, bench.path, bench.text, ...(bench.ifMatch ? [{ ifMatch: bench.ifMatch }] : []));
  };
  await (P.commitChange ? asOneChange(P, name, () => copyNote(copies), run) : allOrNothing(P, name, run));
  return lines;
}

/** The project `pj` with the files copied (`list`: [{ from, to }]) in it as their originals are. */
export function entriesCopied(pj, list) {
  const by = new Map((pj.files ?? []).map((f) => [f.path, f])), made = new Set(list.map((x) => x.to));
  const out = { ...pj, files: [...(pj.files ?? []).filter((f) => !made.has(f.path)), ...list.filter((x) => by.has(x.from)).map((x) => ({ ...by.get(x.from), path: x.to }))] };
  const gone = new Set(pj.excluded ?? []);
  const excluded = [...(pj.excluded ?? []).filter((f) => !made.has(f)), ...list.filter((x) => gone.has(x.from)).map((x) => x.to)];
  if (pj.excluded || excluded.length) out.excluded = excluded;
  if (pj.sourceLanguage) out.sourceLanguage = { ...pj.sourceLanguage, ...Object.fromEntries(list.filter((x) => pj.sourceLanguage[x.from] != null).map((x) => [x.to, pj.sourceLanguage[x.from]])) };
  return out;
}
