// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// try_it of a part package (#8643): the Part editor's Try it (web/js/part-editor.js), the part run alone through the same
// functions (core/part-try.js): its Check first (it cannot be tried with an error), every input at 0, then each step's
// inputs set (those it does not name keep their level) and its outputs read, as clicks on its input pins set them.
import { toolError, projectText } from './mcp-util.js';
import { partCheck, partTryStart, partTryStep, levelsText } from '../core/part-try.js';

export const PART_FILE = /\.silinx-part\.json$/i;

/** try_it's result of the part package `file`, its inputs per step `cycles` ({ pin: 0 or 1 }). */
export async function tryPart(name, file, cycles) {
  const base = file.split('/').pop();
  const text = await projectText(name, file, `no part '${file}' in the project '${name}'`);
  let m;
  try { m = JSON.parse(text); } catch (e) { throw toolError(`${base}: the part's file is not JSON (${e.message})`); }
  const t = await partTryStart(m, await partCheck(m));
  if (t.error) throw toolError(`${base}: ${t.error}`);
  const names = Object.keys(t.levels), steps = [], lines = [];
  // (every step's inputs checked first: nothing run with a wrong one)
  cycles.forEach((c, i) => {
    for (const [k, v] of Object.entries(c)) {
      const pin = names.find((n) => n.toLowerCase() === k.toLowerCase());
      if (!pin) throw toolError(`cycles[${i}]: '${k}' is not an input of ${base}${names.length ? ` (${names.join(', ')})` : ''}`);
      if (![0, 1, '0', '1'].includes(v)) throw toolError(`cycles[${i}].${k}: 0 or 1`);
    }
  });
  for (const [i, c] of cycles.entries()) {
    for (const [k, v] of Object.entries(c)) t.levels[names.find((n) => n.toLowerCase() === k.toLowerCase())] = String(v);
    const r = partTryStep(t);
    if (r.error) throw toolError(`${base}: ${r.error} (step ${i + 1})`);
    steps.push({ inputs: { ...t.levels }, outputs: r.outs });
    lines.push(`Step ${i + 1}: ${levelsText(t.levels)} → ${levelsText(r.outs)}`);
  }
  return { text: [`Try it: ${base}, ${steps.length} step(s)`, ...lines].join('\n'), data: { project: name, file, kind: 'part', steps }, isError: false };
}
