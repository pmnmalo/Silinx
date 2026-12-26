// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device's bench's clock sources checked against its design (#11163), as Check Bench does a bench of several devices'
// (core/bench-check-circuit.js): its top elaborated for its CLK_HZ, only when its bench has a clock source. Isomorphic module.
import { circuitNodePins } from './bench-circuit.js';
import { CLOCKED_KINDS } from './bench-doc.js';
import { sourceNotes, writtenHz } from './bench-own-clock.js';
import { compile, elaborate } from './compile.js';
import { deviceSources } from './device-sources.js';

/** What is said of the clock sources of the circuit `m`, the bench of the System `sys` (singleBenchSystem's, its pins read:
 *  core/bench-constraints.js withNodePins), its design's HDL `hdl()` ([{ path, lang, text }], or its promise): [text]. */
export async function benchClockNotes(sys, m, hdl) {
  const at = sys?.nodes.find((n) => n.circuit), fpgas = (sys?.nodes ?? []).filter((n) => CLOCKED_KINDS.includes(n.kind) && n.module);
  if (!at || !fpgas.length || !m.parts.some((p) => p.type === 'clock')) return [];
  const sources = (await hdl()).filter((s) => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog')), written = {};
  for (const n of fpgas) { try { written[n.id] = writtenHz(elaborate(compile(deviceSources(sources, n.id)), String(n.module)).top?.params); } catch { /* its errors: Check Syntax's */ } }
  return sourceNotes(m, circuitNodePins(sys, at, m, {}).pins, (id) => fpgas.some((n) => n.id === id), written);
}
