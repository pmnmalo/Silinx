// Silinx toolchain - the names of a port's bits by the indexes that the design declares (#11628), in a Yosys netlist's port ({ bits, offset, upto }):
// what every back end reads; a module of its own, light, for the constraints' readers too (parts.js).
/** The index that a port of a Yosys netlist declares for its bit i, bits[0] its least significant: from its offset up, or down to it when it is
 *  declared [0:3] or (0 to 3), its upto (#11628). */
export const portIndex = (p, i) => (p.offset || 0) + (p.upto ? p.bits.length - 1 - i : i);

/** That bit's name as nextpnr has it: q[2], clk (a port of one bit, but one declared from another index than 0: q[3]). */
export const portBitName = (name, p, i) => (p.bits.length > 1 || p.offset ? `${name}[${portIndex(p, i)}]` : name);
