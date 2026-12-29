// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The sources a device of a bench is compiled from (#10308): two devices may each have a module of one name (each its own
// `top`), and a library keeps one module a name; the device's own folder's is the one it runs, then the Library's (lib/),
// then the rest of the project's; the other modules of those files stay. Isomorphic module (browser + Node).
import { inLibrary, nodeOfPath, relInNode } from './bench-layout.js';
import { ON_BENCH } from './project-devices.js';
import { loneDevice } from './import-source.js';

const lc = (s) => String(s ?? '').toLowerCase();
const VHDL = /\b(?:(entity)\s+(\w+)\s+is\b|(package)\s+(body\s+)?(\w+)\s+is\b|(architecture|configuration)\s+(\w+)\s+of\s+(\w+)\s+is\b)/gi;
const VHDL_END = /\bend\b(?:\s+(?:entity|architecture|configuration|package(?:\s+body)?)\b)?(?:\s+(\w+))?\s*;/gi;
// what follows a VHDL unit's end: the context clauses of the next one, the next one, or nothing
const VHDL_NEXT = /^\s*(?:(?:library|use|context)\b[^;]*;\s*)*(?:(?:entity|architecture|package|configuration|context)\b|$)/i;
const VERILOG = /(?<!\bvirtual\s+)\b(module|macromodule|interface|package)\s+(?:(?:automatic|static)\s+)?([A-Za-z_]\w*)/g;
// the directives kept of a Verilog unit taken out: what follows it may need them, or their `endif (with a `define's next lines)
const KEPT = /^[ \t]*`(?:ifn?def|elsif|else|endif|define|undef|timescale|default_nettype|resetall)\b(?:[^\n]*\\\n)*[^\n]*/gm;

const spaces = (t) => t.replace(/[^\n]/g, ' ');
// the code of an HDL source, its comments and strings spaces: each character where it was
const codeOf = (lang, text) => text.replace(lang === 'vhdl' ? /'"'|"[^"\n]*"|--[^\n]*|\/\*[\s\S]*?\*\//g : /"(?:\\.|[^"\\\n])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, spaces);

/** The design units of a source's `code`, in its order: [{ name (lower case; an architecture's, a configuration's: its
 *  entity's), second (an architecture, a configuration, a package's body), start, end }], from its context clauses or its
 *  attributes to its end; end null: none found, a unit half written. */
function unitsOf(lang, code) {
  const units = [], re = new RegExp(lang === 'vhdl' ? VHDL : VERILOG);
  let from = 0;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    let end = null, start = m.index;
    if (lang === 'vhdl') {
      const own = lc(m[2] ?? m[5] ?? m[7]);
      if (/^\s*new\b/i.test(code.slice(re.lastIndex))) end = code.indexOf(';', re.lastIndex) + 1 || null;   // (package p is new …)
      else {
        const ends = new RegExp(VHDL_END);
        ends.lastIndex = re.lastIndex;
        for (let e = ends.exec(code); e && end == null; e = ends.exec(code)) if ((e[1] == null || lc(e[1]) === own) && VHDL_NEXT.test(code.slice(ends.lastIndex))) end = ends.lastIndex;
      }
      start = from;
      units.push({ name: lc(m[2] ?? m[5] ?? m[8]), second: !!(m[4] || m[8]), start, end });
    } else {
      const e = new RegExp(`\\bend${m[1] === 'macromodule' ? 'module' : m[1]}\\b(?:\\s*:\\s*\\w+)?`, 'g');
      e.lastIndex = re.lastIndex;
      if (e.exec(code)) end = e.lastIndex;
      start -= /(?:\(\*(?:(?!\*\))[\s\S])*\*\)\s*)*$/.exec(code.slice(from, start))[0].length;
      units.push({ name: lc(m[2]), second: false, start, end });
    }
    if (end != null) re.lastIndex = from = end;
  }
  return units;
}

/** The modules, entities and packages the HDL source { lang, text } declares (an architecture: its entity), in lower case. */
export const declaredNames = ({ lang, text }) => new Set(unitsOf(lang, codeOf(lang, String(text ?? ''))).map((u) => u.name));

// a source without its units `out`, their lines empty (every other line where it was); null: no code left in it
function without(s, code, out) {
  const cut = (t, keep) => out.reduce((r, u) => r.slice(0, u.start) + keep(r.slice(u.start, u.end), code.slice(u.start, u.end)) + r.slice(u.end), t);
  const keep = (t, c) => {
    let r = spaces(t);
    if (s.lang !== 'vhdl') for (const m of c.matchAll(KEPT)) r = r.slice(0, m.index) + t.slice(m.index, m.index + m[0].length) + r.slice(m.index + m[0].length);
    return r;
  };
  const text = cut(s.text, keep);
  return /`define\b/.test(cut(code, keep)) || /\S/.test(cut(code, spaces).replace(/^[ \t]*`[^\n]*/gm, '')) ? { ...s, text } : null;
}

/** The sources ([{ path, lang, text }]) the device `id` is compiled from, no module of two of them: one its folder declares is
 *  its folder's, else the Library's, else the last one's of the rest of the project (a library keeps the last). The others of
 *  that name give way, each alone: its file's other modules stay, on their lines; a file with none left is left out. (By the
 *  text, not by an order: a library joins to an entity the architectures of every file, and Verilog's directives go from a
 *  file to the next.) A unit with no end is left, its error said. The same array when nothing gives way (or no `id`: a device alone). */
export const deviceSources = (sources, id) => (id == null ? sources : ownFirst(sources, (s) => relInNode(s.path, id) != null));

// whether a file is the bench's own: of no device's folder (`ids`) nor the Library's
const onBench = (path, ids) => nodeOfPath(path, ids) == null && !inLibrary(path);
/** The sources a module of the bench's own is run from (#10562), as deviceSources: the bench's modules before the Library's
 *  before the devices' (`ids`) of their names. */
const benchSources = (sources, ids) => ownFirst(sources, (s) => onBench(s.path, ids));

/** The sources the place `place` runs its modules from, as deviceSources: a device's, the bench's own ('bench'), the Library's
 *  ('lib': its modules before the others' of their names), core/module-places.js's places (#11301). */
export const placeSources = (sources, place, ids) => (ids.includes(place) ? deviceSources(sources, place)
  : place === 'lib' ? ownFirst(sources, (s) => inLibrary(s.path)) : place === 'bench' ? benchSources(sources, ids) : deviceSources(sources, place));

/** The sources the bench's chips of the project's modules are of (#11308): of a name several places have, the bench's own module, else
 *  the Library's, else the last device's. The same array when no name is in two. */
export const chipSources = (sources, ids) => (ids.length ? placeSources(sources, 'bench', ids) : sources);

/** What is said of a chip of the module `mod` of the places `places` (their names), which its name alone does not say whose (#11301). */
export const chipTwinText = (mod, places) => `'${mod}' is a module of ${places.join(' and of ')}: a chip on the bench could not say whose it is. Rename this one, or move it to the bench (its row's Move to ▸)`;

/** Why a part of the type `type` cannot be added to the circuit `path`, or null (#11308): a chip of a module that several devices (of `ids`)
 *  have, and neither the bench nor the Library. In a device's own circuit its module is that device's. */
export function chipNameRefusal(type, path, sources, ids) {
  const mod = /^module:(.+)$/i.exec(String(type ?? ''))?.[1];
  if (!mod || ids.length < 2 || nodeOfPath(path, ids) != null) return null;
  const files = filesDeclaring(sources, mod);
  if (files.some((f) => nodeOfPath(f, ids) == null)) return null;
  const its = ids.filter((id) => files.some((f) => nodeOfPath(f, ids) === id));
  return its.length > 1 ? chipTwinText(mod, its) : null;
}

function ownFirst(sources, own) {
  // (the rest of the project's: each folder of its own, another device's, the last one first)
  const rank = (s) => (own(s) ? 0 : inLibrary(s.path) ? 1 : 2);
  const read = sources.map((s) => { const code = codeOf(s.lang, String(s.text ?? '')); return { s, code, rank: rank(s), units: unitsOf(s.lang, code), out: [] }; });
  const folder = (r) => (r.rank < 2 ? r.rank : lc(r.s.path).split('/').slice(0, -1)[0] ?? '');
  const groups = [...new Set(read.map(folder))].filter((f) => typeof f === 'string').reverse();
  const taken = { first: new Set(), second: new Set() };
  for (const f of [0, 1, ...groups]) {
    const mine = read.filter((r) => folder(r) === f);
    for (const r of mine) r.out = r.units.filter((u) => u.end != null && (taken.first.has(u.name) || (u.second && taken.second.has(u.name))));
    for (const r of mine) for (const u of r.units) if (!r.out.includes(u)) taken[u.second ? 'second' : 'first'].add(u.name);
  }
  return read.some((r) => r.out.length) ? read.map((r) => (r.out.length ? without(r.s, r.code, r.out) : r.s)).filter(Boolean) : sources;
}

/** The design sources ([{ path, lang, text }]) of a project a device is built as (core/bench-fpga-project.js nodeProject's:
 *  its folder's files and the Library's it lists), as its run's (deviceSources); a project of one FPGA alone too, the bench's
 *  modules among its files (#10562). Another project's: as they are. */
export const nodeSources = (project, sources) => deviceSources(sources, project.otherDevices ? project[ON_BENCH][0].id : loneDevice(project));

/** Whether the file `path` may be in the device `id`'s build (#11281): of its folder or the Library's, not another device's nor the
 *  bench's own; a message of no file too. What the check before its build reads. */
export const inBuildOf = (path, id) => !path || relInNode(path, id) != null || inLibrary(path);

/** Whether the file `path` is another device's than `id` (of `ids`), which the device's build does not read. */
export const ofAnother = (path, id, ids) => !inBuildOf(path, id) && nodeOfPath(path, ids) != null;

/** Where the top of the FPGA node `n` is when neither its folder nor the Library has it, by the library `lib` its sources compile
 *  to: { file, other: whether it is another device's }, else null (`ids` the bench's devices; a device alone: null). */
export function topAway(ids, n, lib) {
  const m = ids.length > 1 ? [...lib?.modules?.values() ?? []].find((x) => lc(x.name) === lc(n.module)) : null;
  return m?.file && !inBuildOf(m.file, n.id) ? { file: m.file, other: ofAnother(m.file, n.id, ids) } : null;
}
/** The file of the top of the FPGA node `n` when it is another device's (#11645: its folder renamed by another program): its run
 *  would be the other's; else null (topAway's `ids`, `lib`). In a folder of no device's, it is run: Check Bench warns (#11655). */
export function topElsewhere(ids, n, lib) {
  const at = topAway(ids, n, lib);
  return at?.other ? at.file : null;
}
/** What Check Bench and a run say of it (`file` topElsewhere's). */
export const topElsewhereText = (n, file) => `${n.id}: its top module '${n.module}' is in ${file}, neither in its folder nor in the Library`;
/** What Check Bench says of one in no device's folder (#11655: its folder renamed by another program to a name of no device). */
export const topStrayText = (n, file) => `${n.id}: its top module '${n.module}' is in ${file}, in no device's folder: its build does not find it; put it in ${n.id}/`;

/** The error of a check of the module `mod` for the device `id` when it is another device's alone (#11684: not elaborated, its run
 *  would be the other's), else null (`ids`, `lib` topElsewhere's). */
export function topElsewhereDiag(ids, id, mod, lib) {
  const n = { id, module: mod }, file = id == null ? null : topElsewhere(ids, n, lib);
  return file ? { severity: 'error', file, line: 1, col: 1, tool: 'Silinx', message: topElsewhereText(n, file) } : null;
}

/** The files that declare the module `mod` among `sources` ([{ path, lang, text }]). */
export const filesDeclaring = (sources, mod) => sources.filter((s) => declaredNames(s).has(lc(mod))).map((s) => s.path);

/** The file of the module `mod` for the device `id`: its folder's, else the Library's; null: neither has it. */
export function deviceModuleFile(sources, mod, id) {
  const files = filesDeclaring(sources, mod);
  return files.find((f) => relInNode(f, id) != null) ?? files.find(inLibrary) ?? null;
}

/** The devices (of `ids`) whose folders have a module `mod`. */
export const devicesWith = (sources, mod, ids) => [...new Set(filesDeclaring(sources, mod).map((f) => nodeOfPath(f, ids)).filter((x) => x != null))];

/** Why a test bench of the module `mod`, one of the devices `devices` each, is not made: whose it is not said (#11287). */
export const twinRefusal = (mod, devices) => `'${mod}' is a module of ${devices.join(' and of ')}: say whose the test bench is by its location (${devices[0]}/sim)`;

/** The sources the module `mod` is run from, by its name alone (a test bench, a module simulated, checked, drawn or tried):
 *  its device's (deviceSources), a test bench of a device's running that device's modules; several devices with one of that
 *  name: the last one's, the one a library keeps; the bench's own when no device has it (benchSources). `ids` the bench's devices. */
export function sourcesOfTop(sources, mod, ids) {
  if (!ids.length) return sources;
  const files = filesDeclaring(sources, mod), device = files.map((f) => nodeOfPath(f, ids)).filter((x) => x != null).at(-1);
  return device != null ? deviceSources(sources, device) : files.some((f) => onBench(f, ids)) ? benchSources(sources, ids) : sources;
}

/** A library's messages without those of a module of one name in two places, two devices' folders, the Library, the bench's own
 *  ("module 'top' redefined"): legal on a bench, each its own. */
export const withoutTwins = (errors, ids) => {
  const of = (f) => nodeOfPath(f, ids) ?? (inLibrary(f) ? 'lib/' : '');
  return ids.length ? errors.filter((e) => {
    const was = /\bredefined \(previous in (.*)\)$/.exec(e.message)?.[1], a = was && of(was), b = was && of(e.file);
    return !(was && a !== b);
  }) : errors;
};
