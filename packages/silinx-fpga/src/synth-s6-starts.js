// Silinx toolchain - the Spartan-6's flip-flop and latch instances whose INIT is the opposite of their set or reset (#11738):
// the device has one setting, SRINIT, for the value of both, so an FDP with INIT 0 started at 1 without a word. Each is given
// to Yosys as its own flip-flop or latch, which makes of it what it makes of the source's own (and ISE the same): with a
// synchronous set or reset, a flip-flop that starts at INIT with the set or the reset in its D's logic; with an asynchronous
// one, two flip-flops and a latch that says which is read, and Yosys's warning ("Emulating mismatched async reset and init").
// FD, FDE, LD and LDE (and FD_1, FDE_1) have neither, but are not in Yosys's library: the front end writes them as FDRE or LDCE with
// the reset tied to 0 (yosysCell, silinx-hdl's synth-verilog.js), whose SRINIT is 0, so with INIT 1 they started at 0 too. They come
// here under those two names, and with a reset that is never active Yosys makes one cell that starts at 1, with no warning.

export const S6_STARTS_FILE = 'silinx_s6_starts.v';

// [type, its set or reset, asynchronous, the value it gives, a clock enable, a latch]
const TYPES = [
  ['FDP', 'PRE', true, 1], ['FDPE', 'PRE', true, 1, 'CE'], ['FDS', 'S', false, 1], ['FDSE', 'S', false, 1, 'CE'],
  ['FDC', 'CLR', true, 0], ['FDCE', 'CLR', true, 0, 'CE'], ['FDR', 'R', false, 0], ['FDRE', 'R', false, 0, 'CE'],
  ['LDP', 'PRE', true, 1, null, true], ['LDPE', 'PRE', true, 1, 'GE', true], ['LDC', 'CLR', true, 0, null, true], ['LDCE', 'CLR', true, 0, 'GE', true],
];
// (a pin left out: an enable at 1, a set or reset at 0, as in the device. techmap says of each pin whether it is a constant, and
// a number for what is connected: 0 to 3 for the constants, more for a signal; so 0 and no constant: nothing connected)
const pin = (name, out) => `  parameter _TECHMAP_CONSTMSK_${name}_ = 0; parameter _TECHMAP_CONNMAP_${name}_ = 0;
  wire ${name.toLowerCase()} = _TECHMAP_CONSTMSK_${name}_ == 0 && _TECHMAP_CONNMAP_${name}_ == 0 ? 1'b${out} : ${name};
`;
const moduleOf = ([type, sr, async, value, en = null, latch = false], neg) => {
  const clock = latch ? 'G' : 'C', e = en?.toLowerCase(), r = sr.toLowerCase(), init = 1 - value;
  // (Yosys's own cell, named as the instance: its warning says the instance's name, and a process of a latch would add one)
  const cell = latch ? `DLATCH_PP${value}` : `${async ? '' : 'S'}DFF${en ? 'E' : ''}_${neg ? 'N' : 'P'}P${value}${en ? 'P' : ''}`;
  const pins = latch ? `.E(${neg ? '~' : ''}G${e ? ` & ${e}` : ''})` : `.C(C)${e ? `, .E(${e})` : ''}`;
  const body = `  (* init = 1'b${init} *) wire q;
  \\$_${cell}_ _TECHMAP_REPLACE_ (${pins}, .R(${r}), .D(D), .Q(q));`;
  return `module ${type}${neg ? '_1' : ''} (output Q, input ${clock}, ${en ? `${en}, ` : ''}D, ${sr});
  parameter [0:0] INIT = 1'b${value};
  wire _TECHMAP_FAIL_ = INIT !== 1'b${init};
${en ? pin(en, 1) : ''}${pin(sr, 0)}${body}
  assign Q = q;
endmodule
`;
};
/** Whether the design's text names one of those cells: the step is run for it alone, since it moves the numbers of Yosys's names, whose
 *  order ABC's result follows (uart-fpga's LUTs were 142 for 139). */
export const namesStarts = text => new RegExp(`\\b(?:${TYPES.map(([type]) => type).join('|')})(?:_1)?\\b`).test(text || '');

/** The techmap file (S6_STARTS_FILE) of those instances; any other is left as it is. */
export const S6_STARTS = `// Silinx: a Spartan-6 flip-flop or latch whose INIT is the opposite of its set or reset (#11738)
${TYPES.flatMap(t => [moduleOf(t, false), moduleOf(t, true)]).join('')}`;
