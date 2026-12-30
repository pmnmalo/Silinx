// The drawings of the random search of live sharing's races: each kind's model normalized as its editor has it.
import { normalizeFsm } from '../../core/fsm.js';
import { normalizeModel } from '../../core/asm.js';
import { normalizePetri } from '../../core/petri.js';
import { normalizeDoc } from '../../core/schdoc.js';
import { normalizeCircuit } from '../../core/circuit.js';
import { normalizeTable } from '../../core/logic.js';

export const KINDS = { fsm: { normal: normalizeFsm }, asm: { normal: normalizeModel }, pn: { normal: normalizePetri }, sch: { normal: normalizeDoc }, circ: { normal: normalizeCircuit }, tt: { normal: normalizeTable } };
