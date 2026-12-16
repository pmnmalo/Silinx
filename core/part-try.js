// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A part package's Check and Try it (#6394 phase 4c), the Part editor's (web/js/part-editor.js) and the MCP's (#8643:
// check_drawing, try_it): its draft's problems (core/part-edit.js draftProblems) and, a state machine's or a module's,
// the deeper check (compiled, its ports, run within its budget: core/part-package.js partProblem); Try it, the part run
// alone, its inputs' levels (0 at first) set step by step, its outputs read.
import { draftProblems } from './part-edit.js';

const PKG = () => Promise.all([import('./part-check.js'), import('./part-package.js')]);

/** The deeper check of a state machine's or a module's part (null: none, or not one of those). */
export async function deepPartProblem(m) {
  const k = m?.behaviour?.kind;
  if (k !== 'fsm' && k !== 'hdl') return null;
  const [C, K] = await PKG();
  try { return K.partProblem(C.checkPart(m)); } catch (e) { return e.message; }
}

/** Check: the draft's problems ({ severity, message }), the deeper check's an error after them when the draft has none. */
export async function partCheck(m) {
  const d = draftProblems(m);
  if (d.some((x) => x.severity === 'error')) return d;
  const why = await deepPartProblem(m);
  return why ? [...d, { severity: 'error', message: why }] : d;
}

/** Try it started (`problems`: the Check's): { step(levels) → outputs, levels: every input pin at 0 } or { error }. */
export async function partTryStart(m, problems) {
  const why = problems.find((d) => d.severity === 'error');
  if (why) return { error: `it cannot be tried: ${why.message}` };
  const [C, K] = await PKG();
  let step;
  try { step = K.partStepper(C.checkPart(m)); } catch (e) { return { error: `it cannot be tried: ${e.message}` }; }
  return { step, levels: Object.fromEntries((m.pins ?? []).filter((p) => p.dir === 'in').map((p) => [p.name, '0'])) };
}

/** A step of Try it: its outputs ({ name: level }) or { error } (it stopped: the run's reason). */
export function partTryStep(t) {
  try { return { outs: t.step(t.levels) }; } catch (e) { return { error: `it stopped: ${e.message}` }; }
}

/** Levels as Try it's panel shows them: name=level, two spaces apart ('none': no level). */
export const levelsText = (o, none = 'none') => Object.entries(o ?? {}).map(([k, v]) => `${k}=${v}`).join('  ') || none;
