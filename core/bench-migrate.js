// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's System document migrated onto its bench (#6477, the bench-only design #6431's phase 2): its nodes' settings
// onto their parts (core/system-doc.js benchFromSystem), an FPGA node's interfaces' signals named by its board's pins
// (the pin its constraints put the port on: a UART's tx on JA2), its document then gone. A board with no bench part yet
// (one not drawn: an Arty S7…) keeps its project on its System document (the migration refused, said).
import { readSystem, benchFromSystem, systemFileOf, isSystemFile, BENCH_PATH, OLD_BENCH_PATH } from './system-doc.js';
import { withNodePins, boardPinLocs } from './system-constraints.js';
import { normalizeCircuit } from './circuit.js';
import { partDef, partDefOf } from './circuit-parts.js';
import { BOARD_PARTS } from './circuit-boards.js';

const SIGNALS = { uart: ['tx', 'rx'], spi: ['sck', 'mosi', 'miso', 'ss'], i2c: ['scl', 'sda'] };
const boardType = (b) => BOARD_PARTS.find((d) => d.board === b)?.type ?? null;

/** An FPGA node `n`'s interfaces with each signal named by a port (`pins`: its { port: package pin }) named by its
 *  board's pin there, when it is on one of its connectors' pins; any other kept. */
export function interfacePins(n, pins) {
  const names = new Map([...boardPinLocs(n.board)].map(([name, loc]) => [loc, name]));
  const pin = (v) => names.get(String(pins[v] ?? '').toUpperCase()) ?? v;
  return (n.interfaces ?? []).map((f) => (f.kind === 'gpio' ? { ...f, pins: (f.pins ?? []).map(pin) }
    : { ...f, ...Object.fromEntries((SIGNALS[f.kind] ?? []).filter((k) => f[k] != null).map((k) => [k, pin(f[k])])) }));
}

/**
 * A project's System document migrated onto its bench: { writes: [{ path, text }] (its bench), removes: [its document's
 * path], warnings } or { error } (its document unread, a board with no bench part: the project kept as it is), or null
 * (no System document). `files`: the project's paths; `texts`: their texts (its System document's, its circuits', its
 * FPGA nodes' constraints files). With no System document, a single device project's bench of before renamed (renameOldBench).
 */
export function migrateToBench(files, texts) {
  const doc = files.find(isSystemFile);
  if (!doc) return renameOldBench(files, texts);
  const r0 = readSystem(texts[doc] ?? '', { path: doc });
  if (r0.error) return { error: `${doc}: ${r0.error}` };
  const sys = r0.system, pinned = withNodePins(sys, texts).system;
  const circuits = {};
  for (const n of sys.nodes.filter((x) => x.circuit)) {
    try { circuits[n.id] = normalizeCircuit(JSON.parse(texts[n.circuit] ?? '')); } catch { return { error: `${n.circuit}: its circuit cannot be read` }; }
  }
  const r = benchFromSystem(sys, circuits, { defOf: partDef, boardType, lang: sys.nodes.find((n) => n.lang === 'verilog') ? 'verilog' : 'vhdl' });
  if (r.error) return { error: `${doc}: ${r.error}: kept as it is` };
  // (a node left out of the bench, a circuit of no board: its System would lose it, kept as it is)
  if (r.warnings?.length) return { error: `${doc}: ${r.warnings.join('; ')}: kept as it is` };
  // (a bench elsewhere than a multi-device project's, src/bench.circ.json: the project's System not found on it, kept as it is)
  if (systemFileOf([r.path]) !== r.path) return { error: `${doc}: its bench ${r.path} is not a multi-device project's (${BENCH_PATH}): kept as it is` };
  // (an FPGA node's interfaces on its board's pins, its ports found again through its constraints)
  const parts = r.model.parts.map((p) => {
    // (an FPGA node: its pins read from its constraints, withNodePins's)
    const n = pinned.nodes.find((x) => x.pins && (p.label || p.id) === x.id && partDefOf(p)?.board === x.board);
    return n && p.interfaces?.length ? { ...p, interfaces: interfacePins(n, n.pins ?? {}) } : p;
  });
  const model = normalizeCircuit({ ...r.model, parts, system: sys.name });   // (its System's name kept)
  return { writes: [{ path: r.path, text: `${JSON.stringify(model, null, 2)}\n` }], removes: [doc], warnings: r.warnings };
}

/** Whether a project (`files` its paths) is read from its bench alone (no System document; its bench, #6433). */
export const benchOnly = (files) => !files.some(isSystemFile) && !!systemFileOf(files);

/**
 * A processor board's single device project's bench of before, shield/shield.circ.json, moved to bench/bench.circ.json as a System
 * project's (#6788), its circuit named bench, its node's stimuli (a .stim.json's controls on the node `shield`) the node
 * `bench`'s: { writes, removes, warnings } as migrateToBench's, or null (none, or a bench there already: kept as it is).
 */
export function renameOldBench(files, texts) {
  if (!files.includes(OLD_BENCH_PATH) || files.includes(BENCH_PATH)) return null;
  const text = texts[OLD_BENCH_PATH] ?? '';
  let m = null;
  try { m = JSON.parse(text); } catch { /* moved as it is */ }
  const renamed = m?.name === 'shield' ? `${JSON.stringify({ ...m, name: 'bench' }, null, 2)}\n` : text;
  const NODE = /("node"\s*:\s*)"shield"/;
  const stims = files.filter((f) => /\.stim\.json$/i.test(f) && NODE.test(texts[f] ?? '')).map((f) => ({ path: f, text: texts[f].replaceAll(new RegExp(NODE, 'g'), '$1"bench"') }));
  return { writes: [{ path: BENCH_PATH, text: renamed }, ...stims], removes: [OLD_BENCH_PATH], warnings: [] };
}
