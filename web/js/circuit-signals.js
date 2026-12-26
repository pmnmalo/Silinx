// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The design's signals a bench's FPGA boards and chips show (#8070, core/bench-signals.js partSignals): the circuit
// editor's bench (`bench()`: { path, system, project, read(file) }, web/js/drawings.js) read as a System, a single
// device's its own (core/project-bench-model.js singleBenchSystem), its FPGA nodes' pins read from their constraints files;
// read again when a part of the bench changes and when a file is saved or changed on disk (I/O Pin Planning, its text
// editor, the MCP server), the editor drawn again when they change. In design and while trying it alike.
import { partDefOf } from '/core/circuit-parts.js';
import { partSignals } from '/core/bench-signals.js';
import { boardNodeId } from '/core/bench-circuit.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { singleBenchSystem } from '/core/project-bench-model.js';
import { psTopped } from '/core/project-devices.js';
import { constraintsPaths, withNodePins } from '/core/bench-constraints.js';

const EVENTS = ['silinx:doc-saved', 'silinx:disk-changes', 'silinx:design-changed'];

/** ctx: { bench() (the editor's opts.bench, or none), M() (its circuit), render(), said() (what is said of its clock sources changed) }. Returns { shown() (partSignals', or
 *  null), devices() (each board's or chip's project device by part id, { part, package }: its chip under Show inside, #8225), refresh() (a cheap check, from each drawing: read again only when its devices changed), destroy() }. */
// a lone Zynq device's PS's problems (#9683: its program, its register map, its EMIO lines, as Check Bench says those of
// one of several), its checks loaded with the first such device; null: another project
async function psProblemsOf(b) {
  const pj = b.project;
  if (b.system || b.path !== BENCH_PATH || !pj || !(pj.ps || pj.psClocks || psTopped(pj))) return null;
  const { loneNode, lonePsProblems } = await import('/core/zynq-pl-build.js');
  const node = loneNode(pj, await b.read(b.path).catch(() => ''));
  const map = node?.psMap ? await b.read(node.psMap).catch(() => null) : null;
  return lonePsProblems(node, b.files?.() ?? null, map != null ? { [node.psMap]: map } : null);
}

// a single device's bench's clock sources against its design (#11163: core/bench-clock-check.js, loaded with the first one)
async function clockNotesOf(b, sys, m) {
  if (b.system || !b.hdl || !m.parts.some((p) => p.type === 'clock')) return null;
  const notes = await (await import('/core/bench-clock-check.js')).benchClockNotes(sys, m, b.hdl);
  return notes.length ? notes : null;
}

/** (clocks(): what is said of a single device's bench's clock sources, for the circuit's check, or null; pins(id): the part `id`'s module's pins, { port: loc }, its constraints file's, read again (a promise; + EMIO Line's, #9245); device(): a lone Zynq device's PS's problems, for the circuit's check, or null) */
export function mountCircuitSignals({ bench, M, render, said = () => {} }) {
  let ps = null, clocks = null, shown = null, devices = null, pins = {}, key = null, sys0 = null, turn = 0;
  const show = (s, p = null, c = null) => { if (JSON.stringify([s, p, c]) !== JSON.stringify([shown, ps, clocks])) { const news = JSON.stringify(c) !== JSON.stringify(clocks); shown = s; ps = p; clocks = c; render(); if (news) said(); } };
  // the bench read; its parts' pins as this read them, whatever read is under way after it (undefined: nothing read)
  async function read(force = false) {
    const b = bench?.();
    const parts = (M().parts ?? []).filter((p) => ['board', 'chip'].includes(partDefOf(p)?.kind)).map((p) => [p.id, p.label ?? null, p.type]).concat((M().parts ?? []).filter((p) => p.type === 'clock').map((p) => [p.id, p.hz]));
    const k = JSON.stringify([b?.path ?? null, parts]);
    if (!force && k === key && (b?.system ?? null) === sys0) return;
    key = k; sys0 = b?.system ?? null;
    const my = ++turn;
    if (!b || !parts.length) { show(null); return; }
    const sys = b.system ?? (b.path === BENCH_PATH && b.project ? singleBenchSystem(b.project, M(), b.path) : null);
    if (!sys) { show(null); return; }
    const texts = {};
    for (const f of constraintsPaths(sys)) {
      const t = b.read ? await b.read(f).catch(() => null) : null;
      if (t != null) texts[f] = t; else if (b.texts?.[f] != null) texts[f] = b.texts[f];
    }
    const wrong = await psProblemsOf(b).catch(() => null);
    const pinned = withNodePins(sys, texts).system;
    const said = await clockNotesOf(b, pinned, M()).catch(() => null);
    const own = Object.fromEntries((M().parts ?? []).map((p) => [p.id, pinned.nodes.find((x) => x.id === boardNodeId(p))?.pins ?? {}]));
    if (my !== turn) return own;   // (a later read under way: what is shown is its)
    devices = Object.fromEntries((M().parts ?? []).flatMap((p) => { const n = sys.nodes.find((x) => x.id === boardNodeId(p)); return n?.device ? [[p.id, n.device]] : []; }));
    pins = own;
    show(partSignals(pinned, M()), wrong, said);
    return own;
  }
  const again = () => { read(true).catch(() => {}); };
  for (const e of EVENTS) addEventListener(e, again);
  return {
    shown: () => shown,
    devices: () => devices,
    device: () => ps, clocks: () => clocks,
    pins: async (id) => ((await read(true).catch(() => null)) ?? pins)[id] ?? {},
    refresh: () => { read().catch(() => {}); },
    destroy: () => { for (const e of EVENTS) removeEventListener(e, again); },
  };
}
