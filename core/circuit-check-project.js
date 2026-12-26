// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A circuit checked in its project (Check Circuit, core/circuit-check.js) as its editor checks it: with the project's KiCad
// parts and modules, their live models (#4283, #4284), and a single device's bench's signals at its board's parts or its
// chip's pins (#8070, #8356). Through a project store `P` ({ readProject, fileTree, readFile, readSources }): the MCP's
// check_drawing and a guided lab's step (#3901, core/labs-check.js). Isomorphic module.
import { checkCircuit } from './circuit-check.js';
import { normalizeCircuit } from './circuit.js';
import { useProjectParts } from './circuit-kicad.js';
import { projectHdl } from './drawing-sync.js';
import { singleBenchSystem } from './project-bench-model.js';
import { constraintsPaths, withNodePins } from './bench-constraints.js';
import { partSignals, signalLines } from './bench-signals.js';

/** The signals at a single device's bench's board or chip: { signals, lines, sys, circuit }, or null (not its bench, no device on it). */
export async function benchSignalsOf(P, name, file, m) {
  const c = normalizeCircuit(m), sys = singleBenchSystem(await P.readProject(name), c, file);
  if (!sys) return null;
  const files = await P.fileTree(name), texts = {};
  for (const f of constraintsPaths(sys).filter((x) => files.includes(x))) { try { texts[f] = await P.readFile(name, f); } catch { /* unreadable: none */ } }
  const tried = withNodePins(sys, texts).system, signals = partSignals(tried, c);
  return { signals, lines: signalLines(c, signals), sys: tried, circuit: c };
}

/** What is said of a single device's bench's clock sources (`sig`: benchSignalsOf's, or null), #11163: core/bench-clock-check.js. */
export async function clockNotesOf(P, name, sig) {
  if (!sig?.circuit.parts.some((p) => p.type === 'clock')) return null;
  const { benchClockNotes } = await import('./bench-clock-check.js');
  const { sourcesWithDrawn } = await import('./drawn-sources.js');
  return benchClockNotes(sig.sys, sig.circuit, () => sourcesWithDrawn(P, name));
}

/** The circuit `m` at `file` of the project `name`: its Check's messages, [{ severity, message, ref }]. */
export async function checkProjectCircuit(P, name, file, m) {
  await useProjectParts(P, name);
  const hdl = await projectHdl(P, name), sig = await benchSignalsOf(P, name, file, m);
  return checkCircuit(normalizeCircuit(m), undefined, { ...hdl, path: file, signals: sig?.signals ?? null, clocks: await clockNotesOf(P, name, sig) });
}
