// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The design's signals at a bench's boards and chips (#8070): each FPGA board's or bare chip's part of a bench drawn with
// the port its device's constraints put on each of its package pins, as the Board Emulator labels its parts (its LEDs',
// switches', buttons', digits' led<1>, sw<0>…: web/js/circuit-draw-board.js, web/js/circuit-draw-chip.js), in design and
// while trying it. Isomorphic module (browser + Node).
import { partDefOf } from './circuit-parts.js';
import { boardNodeId } from './system-circuit.js';
import { BOARDS } from './boards.js';

/**
 * The signals at the boards and chips of the circuit `m` (a bench): { part id: { package pin (upper case): port } } for
 * each board or chip part that is an FPGA node of the System `sys` (its nodes' `pins` read from their constraints:
 * core/system-constraints.js withNodePins); a part of no FPGA node left out (its parts drawn with no signal).
 */
export function partSignals(sys, m) {
  const out = {};
  for (const p of m?.parts ?? []) {
    if (!['board', 'chip'].includes(partDefOf(p)?.kind)) continue;
    // (its node's pins, an FPGA's read from its constraints: a microcontroller's node has none)
    const n = (sys?.nodes ?? []).find((x) => x.id === boardNodeId(p));
    if (!n?.pins) continue;
    out[p.id] = Object.fromEntries(Object.entries(n.pins ?? {}).filter(([, loc]) => loc).map(([port, loc]) => [String(loc).toUpperCase(), port]));
  }
  return out;
}

/** The signal at a board's resource `res`'s pin `k` (`board` core/boards.js's, `sig` partSignals' of its part): its port,
 *  '—' when no port is there, null when the part has no signals (no device's constraints known). */
export function resourceSignal(board, sig, res, k = 0) {
  if (!sig) return null;
  const loc = board?.resources?.find((r) => r.name === res)?.pins?.[k];
  return (loc && sig[String(loc).toUpperCase()]) || '—';
}

// (ports in their order: led<2> before led<10>)
const byPort = ([a], [b]) => a.localeCompare(b, 'en', { numeric: true });

/** The signals of partSignals (`sig`) at the boards' parts and the chips' pins of the circuit `m` said, a line each (the
 *  MCP's check_drawing of a bench, before its check's lines: what its drawing shows): `Signals at fpga (Digilent Basys2): led<0> at LED0 (M5), …`, a
 *  port on no part of its board at its pin; none for a part with no port on its pins. */
export function signalLines(m, sig) {
  const out = [];
  for (const p of m?.parts ?? []) {
    const ports = Object.entries(sig?.[p.id] ?? {}).map(([loc, port]) => [port, loc]).sort(byPort);
    if (!ports.length) continue;
    const d = partDefOf(p), board = d.kind === 'board' ? BOARDS.find((b) => b.id === d.board) : null;
    // (a header's pin by its silkscreen's name, JA1; a part of the board by its resource's, LED0)
    const at = (loc) => {
      const q = board && d.pins.find((x) => String(x.loc ?? '').toUpperCase() === loc);
      if (q) return `${q.name} (${loc})`;
      for (const r of board?.resources ?? []) {
        const k = (r.pins ?? []).findIndex((x) => String(x).toUpperCase() === loc);
        if (k >= 0) return `${r.name.toUpperCase()}${r.pins.length > 1 ? k : ''} (${loc})`;
      }
      return loc;
    };
    out.push(`Signals at ${boardNodeId(p)} (${d.title}): ${ports.map(([port, loc]) => `${port} at ${at(loc)}`).join(', ')}`);
  }
  return out;
}
