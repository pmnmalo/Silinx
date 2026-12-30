// Silinx toolchain - the start of a register of VHDL's type bit or bit_vector whose source writes no value (#11567). XST gives
// an internal signal's, a latch's too, a process variable's and an array of bit's INIT 0 on the Spartan-3E and the Spartan-3A; none to a port's,
// a record's field's nor an array of bit_vector's, and none on the Spartan-6. So the front end names those registers beside the
// Verilog (bitStarts) and leaves the text the same for every family; the zero is written here, at their declarations, before
// any of the synthesis's candidates is made: with an asynchronous preset one would start at 1 with none.

// the families whose registers of bits start at 0
const STARTS_AT_0 = new Set(['spartan3e', 'spartan3a']);

/** A synthesis input ({ text, bitStarts, … }) as the family takes it: its registers of bits at 0 where XST's are. */
export function withBitStarts(input, family = 'spartan3e') {
  if (!input.bitStarts?.length || !STARTS_AT_0.has(family)) return input;
  const names = new Set(input.bitStarts);
  const text = input.text.replace(/^  (?:\(\* .* \*\) )?(?:logic|reg) \[(\d+):0\] (\\\S+ |[\w$]+)(?: \[0:(\d+)\])?;$/gm, (line, hi, name, last) => {
    if (!names.has(name.trim())) return line;
    const zero = `${Number(hi) + 1}'h0`;
    if (last === undefined) return `${line.slice(0, -1)} = ${zero};`;
    // (an array of bits: its words, on the declaration's line: Yosys's messages keep their lines)
    return `${line} initial begin ${Array.from({ length: Number(last) + 1 }, (_, k) => `${name}[${k}] = ${zero}; `).join('')}end`;
  });
  return { ...input, text, bitStarts: [] };
}
