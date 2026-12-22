// Why a logic IC of KiCad's libraries is drawn only (#9236, docs/user/en/circuits-reference.md): its Part info says it,
// by its symbol's part number: a symbol whose pins are not its datasheet's, a table that could not be read, a function
// that is not logic. Isomorphic module.

const WHY = {
  7454: 'KiCad\'s 7454 symbol is not the chip of its datasheet: it has its output on pin 6, where TI\'s 7454 has it on pin 8 (pin 6 not connected). The 74LS54N behaves.',
};

/** Why the KiCad part `kicad` ({ value, symbol }) is drawn only, or null: none known. */
export const drawnWhy = (kicad) => WHY[kicad?.value] ?? WHY[kicad?.symbol] ?? null;
