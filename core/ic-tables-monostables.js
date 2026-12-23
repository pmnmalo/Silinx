// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The monostables' function tables (#9237, core/ic-tables.js), as their data sheets write them. Isomorphic module.
const PULSE = '⊓: a pulse at 1, ⊔: a pulse at 0; its length is its resistor\'s and capacitor\'s.';
const EACH = 'each monostable (1, 2)';
const dual = (cols, rows, notes) => ({ section: EACH, cols, outs: ['1Q', '1Q̅'], rows, notes });
const N123 = ['1CLR̅', '1A̅', '1B'];
const R123 = [['0', 'X', 'X', '0', '1'], ['X', '1', 'X', '0', '1'], ['X', 'X', '0', '0', '1'], ['1', '0', '↑', '⊓', '⊔'], ['1', '↓', '1', '⊓', '⊔']];
const again = dual(N123, [...R123, ['↑', '0', '1', '⊓', '⊔']], [PULSE, 'Retriggerable: one more trigger before the pulse ends, and it lasts its whole length from there. A pulse under way goes on whatever A̅ and B do.']);
const cmos = (cols) => ({ section: EACH, cols, outs: ['Q1', 'Q̅1'], rows: [['0', 'X', 'X', '0', '1'], ['1', '↑', '1', '⊓', '⊔'], ['1', '0', '↓', '⊓', '⊔'], ['1', '↑', '0', '0', '1'], ['1', '1', '↓', '0', '1']],
  notes: [PULSE, 'Retriggerable: one more trigger before the pulse ends, and it lasts its whole length from there. The reset\'s rise starts none.'] });

export const MONOSTABLE_TABLES = {
  74121: { cols: ['A1', 'A2', 'B'], outs: ['Q', 'Q̅'], rows: [['X', 'X', '0', '0', '1'], ['1', '1', 'X', '0', '1'], ['1', '↓', '1', '⊓', '⊔'], ['↓', '1', '1', '⊓', '⊔'], ['↓', '↓', '1', '⊓', '⊔'], ['0', 'X', '↑', '⊓', '⊔'], ['X', '0', '↑', '⊓', '⊔']],
    notes: [PULSE, 'Not retriggerable: a pulse under way goes on, whatever its inputs do.'] },
  74122: { cols: ['CLR̅', 'A1', 'A2', 'B1', 'B2'], outs: ['Q', 'Q̅'], rows: [['0', 'X', 'X', 'X', 'X', '0', '1'], ['X', '1', '1', 'X', 'X', '0', '1'], ['X', 'X', 'X', '0', 'X', '0', '1'], ['X', 'X', 'X', 'X', '0', '0', '1'],
    ['1', '0', 'X', '↑', '1', '⊓', '⊔'], ['1', '0', 'X', '1', '↑', '⊓', '⊔'], ['1', 'X', '0', '↑', '1', '⊓', '⊔'], ['1', 'X', '0', '1', '↑', '⊓', '⊔'], ['1', '1', '↓', '1', '1', '⊓', '⊔'], ['1', '↓', '↓', '1', '1', '⊓', '⊔'], ['1', '↓', '1', '1', '1', '⊓', '⊔'], ['↑', '0', 'X', '1', '1', '⊓', '⊔'], ['↑', 'X', '0', '1', '1', '⊓', '⊔']],
  notes: [PULSE, 'Retriggerable: one more trigger before the pulse ends, and it lasts its whole length from there. A pulse under way goes on whatever A1, A2, B1 and B2 do.'] },
  74123: again, '74HC123': again, '74AHCT123': again,
  74221: dual(N123, R123, [PULSE, 'Not retriggerable: a pulse under way goes on, whatever A̅ and B do.', 'CLR̅ rising with A̅ = 0 and B = 1 starts a pulse too, if A̅ was 1 or B was 0 since the last one, while CLR̅ was 1.']),
  4098: cmos(['RESET̅1', '+TR1', '-TR1']), 4528: cmos(['CD̅1', 'A1', 'B1']), 4538: cmos(['RESET̅1', 'A1', 'B1']),
};
