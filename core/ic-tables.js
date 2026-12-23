// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The function tables of the sequential ICs of a circuit (#8289), as their datasheets write them, for Part Info
// (core/part-datasheet.js): a gate IC's truth table is computed from its gates, a sequential IC's is written here, each
// row checked against the IC's own model by simulation (test/ic-tables.test.js: test/ic-table-model.js steps the model).
// The tables by kind: the flip-flops and latches (core/ic-tables-ff.js), the counters (core/ic-tables-counters.js), the
// shift registers, the registers and the register files (core/ic-tables-registers.js).
//
// A table: { section? (a dual or quad IC's: 'each flip-flop'), cols (its inputs: a pin's name, or a group's), outs (its
// outputs: a pin's name, or a group's), groups? ({ name: [pins…] }: 'A–D': ['A', 'B', 'C', 'D'], its first pin its least
// significant bit), mods? ({ group: n }: a counter's modulus, 2^bits else), serial? ({ 'shift right': pin, 'shift left': pin }),
// rows: [[…its cols' values, …its outs' values]], notes? }.
//   an input: '0', '1', 'X' (either), '↑' (a rising edge: 0 then 1), '↓' (a falling edge); a group: 'X', a value of its
//     pins ('0000', its first pin first), or its name in lower case ('a–d': any data, which an output may copy);
//   an output: '0', '1', 'Z' (off: three-state, or an open collector's 1), 'Q0' and 'Q̅0' (as it was: Q's, Q̅'s), 'toggle', an input's
//     name (its level: 'D'), a group's value ('0000'), an input group's data ('a–d'), 'count up', 'count down', 'shift
//     right' (each pin takes the one before's, the first the serial input's), 'shift left' (each pin the one after's, the
//     last the serial input's), '⊓' and '⊔' (a monostable's pulse, at 1 and at 0, #9237), '—' (not given by the row).
// Isomorphic module.
import { FF_TABLES } from './ic-tables-ff.js';
import { COUNTER_TABLES } from './ic-tables-counters.js';
import { REGISTER_TABLES } from './ic-tables-registers.js';
import { MONOSTABLE_TABLES } from './ic-tables-monostables.js';

/** Each sequential IC's function table, by its type. */
export const IC_TABLES = { ...FF_TABLES, ...COUNTER_TABLES, ...REGISTER_TABLES, ...MONOSTABLE_TABLES };
