// Silinx toolchain - the Gowin's carry chains whose carry in comes from the logic (a + b + cin), as nextpnr-himbaechel-gowin routes
// them (#11824). nextpnr puts an ALU before the chain that turns the signal, on its I0, into a carry; the package Silinx pins gives
// it the LUT 0x505a, a carry out of I0 OR CIN, and leaves its CIN open: on the chip, that carry then depends on where the adder is
// placed. nextpnr corrected it in 6030081 (2026-09-13), after that package: 0x000a, a carry out of I0 alone. Here the same, in the
// routed design, before the bitstream and the simulation model are made of it. When the package is updated to one with 6030081,
// this module goes: test/gowin-carry-in.test.js fails then.

const FAULTY = '0101000001011010', RIGHT = '0000000000001010';   // (0x505a, 0x000a)
const isFaulty = c => c.type === 'ALU' && c.parameters?.CIN_NETTYPE === 'LOGIC' && String(c.parameters.RAW_ALU_LUT ?? '').slice(-16) === FAULTY && !c.connections?.CIN?.length;

/** nextpnr's routed design (its --write JSON) with the carry in of each chain from the logic its signal's alone. The same text when
 *  it has none to change. */
export function gowinCarryIns(routedText) {
  if (!routedText.includes(FAULTY)) return routedText;
  const j = JSON.parse(routedText);
  let changed = false;
  for (const m of Object.values(j.modules || {})) for (const c of Object.values(m.cells || {})) {
    if (!isFaulty(c)) continue;
    c.parameters.RAW_ALU_LUT = c.parameters.RAW_ALU_LUT.slice(0, -16) + RIGHT;
    changed = true;
  }
  return changed ? JSON.stringify(j, null, 2) : routedText;
}
