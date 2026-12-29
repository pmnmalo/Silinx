// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Library modules an FPGA's build uses and its Modules do not list (#11288): those its top module's hierarchy takes from
// the Library (lib/), directly or through another, a package's too, none that its own folder has. A build lists them in the
// device's Modules (its bench part's `modules`, #7197) before it starts, and says so in one line, alone on the bench or beside
// others alike; one that cannot be written builds with them all the same (withUsed). The interface's builds (web/js/library-used-ui.js)
// and the MCP's. Isomorphic module.
import { compileForList } from './uvm-outline.js';
import { instancesOf } from './hier-order.js';
import { inLibrary, relInNode } from './bench-layout.js';
import { BENCH_PATH, readBenchModel } from './bench-doc.js';
import { listModule } from './module-drop.js';
import { normalizeCircuit } from './circuit.js';
import { textTag } from './text-tag.js';

const lc = (s) => String(s ?? '').toLowerCase();

/** The Library modules the FPGA `node` uses and does not list: [{ name, file }], in the order its hierarchy meets them.
 *  `sources`: the project's HDL ([{ path, lang, text, role }], readSources's). */
export function unlistedModules(node, sources) {
  if (!node?.module) return [];
  const of = (s) => { const r = relInNode(s.path, node.id); return r != null ? !/^(build|sim|ps)\//i.test(r) : inLibrary(s.path) && !/^lib\/sim\//i.test(s.path); };
  const hdl = sources.filter((s) => !s.missing && ['vhdl', 'verilog'].includes(s.lang) && (s.role || 'design') === 'design' && of(s));
  if (!hdl.some((s) => inLibrary(s.path))) return [];
  // (its own first, as its build takes them: the Library's module of that name not read)
  const units = new Map(), own = (u) => !inLibrary(u.file);
  let parsed;
  try { parsed = compileForList(hdl).parsed; } catch { return []; }
  for (const u of parsed.flatMap((p) => p.units.map((x) => ({ ...x, file: x.file ?? p.file })))) {
    if (!['module', 'package'].includes(u.kind)) continue;
    const was = units.get(lc(u.name));
    if (!was || (own(u) && !own(was))) units.set(lc(u.name), u);
  }
  // (a name selected with no use clause: work.pkg.k)
  const text = new Map(hdl.map((s) => [s.path, s])), selected = (u) => {
    const s = text.get(u.file);
    return s?.lang === 'vhdl' ? [...String(s.text ?? '').replace(/--[^\n]*/g, '').matchAll(/\bwork\s*\.\s*(\w+)/gi)].map((m) => m[1]) : [];
  };
  const seen = new Set(), used = [], todo = [node.module];
  while (todo.length) {
    const u = units.get(lc(todo.shift()));
    if (!u || seen.has(u)) continue;
    seen.add(u);
    if (!own(u)) used.push({ name: u.name, file: u.file });
    todo.push(...(u.kind === 'module' ? instancesOf(u).map((i) => i.module) : []), ...(u.uses ?? []), ...selected(u));
  }
  // (a file one of its Modules brings already)
  const listed = new Set((node.modules ?? []).map(lc)), files = new Set([...units.values()].filter((u) => !own(u) && listed.has(lc(u.name))).map((u) => u.file));
  return used.filter((u) => !listed.has(lc(u.name)) && !files.has(u.file));
}

const named = (list) => list.map((u) => `${u.name} (${u.file})`).join(', ');
/** The line of the modules `list` added to the device `id`'s Modules, and that of those its build takes unlisted. */
export const addedLine = (id, list) => `${id}: ${named(list)} used and not in its Modules: added`;
export const notAddedLine = (id, list, why) => `${id}: ${named(list)} used and not in its Modules, not added (${why}): built with ${list.length > 1 ? 'them' : 'it'}`;

/** The FPGA `node` as its build takes it, with what it uses and does not list: { node, list }. */
export function withUsed(node, sources) {
  const list = unlistedModules(node, sources);
  return { node: list.length ? { ...node, modules: [...(node.modules ?? []), ...list.map((u) => u.name)] } : node, list };
}

/** What the devices `ids` (every FPGA's when null) of the project `name` of the store `P` use and do not list, listed in their
 *  Modules, the bench written once (not when nothing is missing): { lines, text (the bench written, or null) }. */
export async function listUsed(P, name, ids = null) {
  const text = await P.readFile(name, BENCH_PATH).catch(() => null);
  const nodes = text == null ? [] : (readBenchModel(text, { path: BENCH_PATH, project: name }).system?.nodes ?? []).filter((n) => n.module && (!ids || ids.includes(n.id)));
  if (!nodes.length) return { lines: [], text: null };
  const sources = await P.readSources(name), found = nodes.map((n) => ({ id: n.id, list: unlistedModules(n, sources) })).filter((x) => x.list.length);
  if (!found.length) return { lines: [], text: null };
  let m = normalizeCircuit(JSON.parse(text));
  for (const x of found) for (const u of x.list) {
    const r = listModule(m, x.id, u.name);
    if (r.error) throw new Error(r.error);
    m = r.model ?? m;
  }
  const out = JSON.stringify(m, null, 2);
  try { await P.writeFile(name, BENCH_PATH, out, { ifMatch: textTag(text) }); } catch (e) { return { lines: found.map((x) => notAddedLine(x.id, x.list, e.message)), text: null }; }
  return { lines: found.map((x) => addedLine(x.id, x.list)), text: out };
}

/** The FPGA `node` of the project `name` as it is built, what it uses listed first (listUsed, when nobody did before the
 *  build), said by `say`: the node with it, listed on the bench or not. */
export async function builtNode(P, name, node, say) {
  const { node: whole, list } = withUsed(node, await P.readSources(name));
  if (list.length) for (const l of (await listUsed(P, name, [node.id])).lines) say(l);
  return whole;
}
