// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The logic analyzer's settings a project of before has in its silinx.json (`capture`, #3176), put on its bench's devices as it
// opens (#11281, core/project-open.js's last step): a single device's on its part; of several, whose every FPGA was built with
// them, on each FPGA with none of its own, its placed circuits' too, so the builds are the same as before (a design they do
// not fit is refused by its build, as it was). Its version kept first; put back as it was when it cannot be written.
import { BENCH_PATH, partNodeKind } from './bench-doc.js';
import { benchDevices } from './bench-shape.js';
import { captureOf } from './capture-settings.js';
import { circuitsByName, flattenBench } from './bench-flatten.js';
import { partDefOf } from './circuit-parts.js';

const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
const isFpga = (p) => partNodeKind(p, partDefOf(p)) === 'fpga';
const placed = (m) => m.parts.map((p) => /^module:(.+)/.exec(String(p.type ?? ''))?.[1]?.toLowerCase()).filter(Boolean);

/** The step of a project's opening (`io`: core/project-open.js openMigration's): the line that says it, or null (nothing to do). */
export async function captureStep(io) {
  const capture = captureOf(io.project?.capture);
  if (!capture || !io.files.includes(BENCH_PATH)) return null;
  const text = await io.read(BENCH_PATH).catch(() => null), bench = parse(text);
  if (!Array.isArray(bench?.parts)) return null;
  // (its circuits read when its bench places one, #7716)
  const texts = { [BENCH_PATH]: text }, circuits = {};
  if (placed(bench).length) for (const f of io.files.filter((x) => /\.circ\.json$/i.test(x) && x !== BENCH_PATH)) circuits[f] = texts[f] = await io.read(f).catch(() => null);
  const devices = benchDevices(flattenBench(bench, circuits).model);
  // (one device, a circuit's: its settings stay its project's, as its board and its top do)
  if (devices.length === 1 && !bench.parts.some(isFpga)) return null;
  const byName = circuitsByName(circuits), seen = new Set(), writes = [], names = [];
  const give = (path, model) => {
    if (seen.has(path)) return;
    seen.add(path);
    const mine = model.parts.filter((p) => isFpga(p) && !p.capture);
    if (mine.length) {
      names.push(...mine.map((p) => p.label || p.id));
      writes.push({ path, text: `${JSON.stringify({ ...model, parts: model.parts.map((p) => (mine.includes(p) ? { ...p, capture } : p)) }, null, 2)}\n` });
    }
    for (const n of placed(model)) if (byName[n]) give(byName[n].path, byName[n].model);
  };
  give(BENCH_PATH, bench);
  if (!names.length) return null;
  const { capture: _, ...json } = io.project;
  await io.keepVersion();
  const done = [];
  try {
    for (const w of writes) { done.push(w.path); await io.writeFile(w.path, w.text); }
    await io.writeProject(json, { kept: true });
  } catch (e) {
    const left = [];
    for (const f of done) await io.writeFile(f, texts[f]).catch((x) => left.push(`${f} (${x?.message || x})`));
    return `ERROR: Project "${io.name}": its logic analyzer's settings not put on its devices (${e?.message || e}): ${left.length ? `not all put back, ${left.join(', ')}` : 'left as it was'}, its version before kept.`;
  }
  return `Project "${io.name}": its logic analyzer's settings on its bench's ${names.length === 1 ? 'FPGA' : 'FPGAs'} (${names.join(', ')}), each its own now, its version before kept.`;
}
