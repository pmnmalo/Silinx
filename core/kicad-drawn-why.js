// Why a logic IC of KiCad's libraries is drawn only (#9236, docs/user/en/circuits-reference.md): its Part info says it,
// by its symbol's part number: a symbol whose pins are not its datasheet's, a table that could not be read, a function
// that is not logic. Isomorphic module.

const PHI = 'KiCad\'s 4060 and 74HC4060 symbols are not the chip of their datasheet: they have pins 9 and 10 as inputs, where ST\'s and TI\'s 4060 have the oscillator\'s outputs. The KiCad catalogue\'s 4060 and 74HC4060, those two pins corrected, behave.';
const WHY = {
  '74LS385': 'KiCad\'s 74LS385 symbol cannot be the chip: of its four adders\' sums, it has two (pins 2 and 9) as inputs and two (pins 12 and 19) as outputs. No datasheet of the 74LS385 could be read to put it right.',
  7454: 'KiCad\'s 7454 symbol is not the chip of its datasheet: it has its output on pin 6, where TI\'s 7454 has it on pin 8 (pin 6 not connected). The 74LS54N behaves.',
  4060: PHI, '74HC4060': PHI,
  // (#9237: not logic)
  4046: 'A phase-locked loop: its oscillator\'s frequency follows a voltage, a capacitor and resistors. That is analog, not logic: it is not simulated.',
  4047: 'A multivibrator that oscillates by itself, at a period its resistor and capacitor set: it is not simulated. A clock source gives a clock.',
  '74LS629': 'Two voltage-controlled oscillators: their frequency follows a voltage and a capacitor. That is analog, not logic: they are not simulated. A clock source gives a clock.',
  '74LS293': 'KiCad\'s 74LS293 symbol is not the chip of its datasheet: it is its 74LS290\'s, with set inputs on pins 1 and 3, where TI\'s 74LS293 has them not connected. The library\'s 74293 behaves.',
};

/** Why the KiCad part `kicad` ({ value, symbol }) is drawn only, or null: none known. */
export const drawnWhy = (kicad) => WHY[kicad?.value] ?? WHY[kicad?.symbol] ?? null;
