// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench as it is on the disk now, for a command on its devices that rewrites it (Delete, Change…, #9394): another
// program's change that the open bench does not show yet is kept, not written over with the editor's copy. Loaded when used.
import { S } from './app.js';
import { api } from './api.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { normalizeCircuit } from '/core/circuit.js';

const named = (p) => String(p.label || p.id);

/** The bench of the open project read again: { model, text }; an Error when one of `parts`, those the command was asked
 *  for, is not on it any more, or is another device by now. */
export async function benchNow(parts) {
  const text = await api.readFile(S.project.name, BENCH_PATH), model = normalizeCircuit(JSON.parse(text));
  const other = parts.find((p) => !model.parts.some((x) => x.id === p.id && x.type === p.type && named(x) === named(p)));
  if (other) throw new Error(`${named(other)} was changed in ${BENCH_PATH} by another program meanwhile: nothing done`);
  return { model, text };
}
