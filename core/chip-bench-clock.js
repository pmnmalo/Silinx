// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bare FPGA chip's bench made before #11163: its clock source at 50 Hz, the most one could give, where its design is written
// for 50 MHz (its CLK_HZ). When the project opens (core/project-open.js) that clock source, still as Silinx placed it, takes the
// design's frequency, the project's version before kept; one set to 50 Hz since (`hzSet`), or with another part on its net, is
// the user's: left, the bench's Check and its Try it say what the design expects (core/bench-own-clock.js). Isomorphic module, no DOM.
import { BENCH_PATH } from './bench-doc.js';

/** The clock sources of the bench `m` (its document read) still as core/chip-bench.js placed them before: [part]. */
function placedClocks(m) {
  const parts = Array.isArray(m?.parts) ? m.parts : [];
  if (!parts.some((p) => /^chip:/.test(p?.type))) return [];
  return parts.filter((p) => p?.type === 'clock' && /^X\d+$/.test(p.id) && p.label && p.hz === 50 && !p.hzSet);
}

/** The step of a project's opening (`io`: core/project-open.js openMigration's): the line that says it, or null (nothing to do). */
export async function chipClockStep(io) {
  const pj = io.project;
  if (!io.files.includes(BENCH_PATH) || !pj?.top) return null;
  const text = await io.read(BENCH_PATH).catch(() => '');
  if (!/"chip:/.test(text) || !/"clock"/.test(text)) return null;
  let doc;
  try { doc = JSON.parse(text); } catch { return null; }
  const mine = placedClocks(doc);
  if (mine.length !== 1) return null;
  const [{ normalizeCircuit }, { circuitNets }, { partDefOf, CLOCK_HZ }, { exampleHz }, { clockText }, { drawingText }] = await Promise.all([
    import('./circuit.js'), import('./circuit-net.js'), import('./circuit-parts.js'), import('./chip-bench.js'), import('./circuit-clocks.js'), import('./drawing-kinds.js')]);
  const m = normalizeCircuit(doc), chips = m.parts.filter((p) => partDefOf(p)?.kind === 'chip');
  if (chips.length !== 1 || partDefOf(chips[0]).board) return null;
  const { nets, pinNet } = circuitNets(m), on = nets[pinNet.get(`${mine[0].id}.1`)]?.pins ?? [];
  if (on.some((q) => q.part !== mine[0].id && q.part !== chips[0].id)) return null;
  const files = {};
  for (const f of [...(pj.files ?? []).map((x) => x.path), pj.constraints].filter(Boolean)) files[f] = await io.read(f).catch(() => null);
  const hz = await exampleHz(pj, files);
  if (!hz) return null;   // (its top does not elaborate now: at a next opening)
  await io.keepVersion();
  mine[0].hz = hz;
  if (hz === CLOCK_HZ.max) mine[0].hzSet = true;
  await io.writeFile(BENCH_PATH, drawingText(BENCH_PATH, doc));
  return `Project "${io.name}": its bench's clock source ${mine[0].label} set to ${clockText(hz)}, the clock its design is written for (50 Hz before, #11163), its version before kept.`;
}
