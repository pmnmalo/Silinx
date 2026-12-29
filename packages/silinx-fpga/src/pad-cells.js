// The pad cells of each family, as its finished netlist names them, for pad-readers.js (#10882, #10899): what each cell is on its pin, the
// bidirectional one that a pin read beside its output is built as, the buffer of an output.
//   role(cell) -> null, or { kind: 'in', 'out' (always on), 'tri' (with an enable) or 'io'; pad: its pin on the port; o: what the design
//     reads of it (in, io) }
//   io: { type, o: its output, make(cell): the cell made one, its pad's pin renamed }; name: what the messages call it
//   out: the buffer of an output of the design, { type, i, o }, or null: Place & Route gives it
//   clock: the clock buffer that Yosys's clkbufmap puts on a pin, { type, i, o }, or null
//   inout: the port of such a pin is written inout, as the family's nextpnr wants it; whole: one cell is the whole pad, never a half of it
//   padPin(cell): the pad's pin on the design's own cell, where the netlist's is another
//   place, standard: the settings two halves of one pad may give twice; file: where the constraints are given

const typed = roles => c => roles[c.type] ?? null;
/** cell made the type `to`, its pad's pin `from` renamed `pad`, its enable t on when it had none. */
const retype = (to, pad, t) => (c, from) => {
  c.type = to;
  const { [from]: bits, ...rest } = c.connections, { [from]: _, ...dirs } = c.port_directions;
  c.connections = { [t]: ['0'], ...rest, [pad]: bits };
  c.port_directions = { [t]: 'input', ...dirs, [pad]: 'inout' };
};
const kit = k => ({ inout: true, whole: false, clock: null, out: null, place: 'LOC', standard: 'IOSTANDARD', file: 'the constraints', ...k });

const input = { kind: 'in', pad: 'I', o: 'O' }, output = kind => ({ kind, pad: 'O' });
/** The Spartan-3E's, the Spartan-6's and the 7-series'. */
const XILINX = kit({
  inout: false,
  role: typed({ IBUF: input, IBUFG: input, OBUF: output('out'), OBUFT: output('tri'), IOBUF: { kind: 'io', pad: 'IO', o: 'O' } }),
  io: { type: 'IOBUF', o: 'O', make: retype('IOBUF', 'IO', 'T') }, out: { type: 'OBUF', i: 'I', o: 'O' }, clock: { type: 'BUFG', i: 'I', o: 'O' }, file: 'the UCF',
});
const XC7 = { ...XILINX, inout: true, file: 'the XDC' };

/** The CrossLink-NX's and the Certus-NX's. */
const NEXUS = kit({
  role: typed({ IB: input, OB: output('out'), OBZ: output('tri'), BB: { kind: 'io', pad: 'B', o: 'O' } }),
  io: { type: 'BB', o: 'O', make: retype('BB', 'B', 'T') }, out: { type: 'OB', i: 'I', o: 'O' }, standard: 'IO_TYPE',
});

/** Gowin's (OEN: 1 releases the pin, as a T). */
const GOWIN = kit({
  role: typed({ IBUF: input, OBUF: output('out'), TBUF: output('tri'), IOBUF: { kind: 'io', pad: 'IO', o: 'O' } }),
  io: { type: 'IOBUF', o: 'O', make: retype('IOBUF', 'IO', 'OEN') }, out: { type: 'OBUF', i: 'I', o: 'O' }, standard: 'IO_TYPE',
});

const GATEMATE = kit({
  role: typed({ CC_IBUF: { kind: 'in', pad: 'I', o: 'Y' }, CC_OBUF: output('out'), CC_TOBUF: output('tri'), CC_IOBUF: { kind: 'io', pad: 'IO', o: 'Y' } }),
  io: { type: 'CC_IOBUF', o: 'Y', make: retype('CC_IOBUF', 'IO', 'T') }, out: { type: 'CC_OBUF', i: 'A', o: 'O' }, clock: { type: 'CC_BUFG', i: 'I', o: 'O' },
  place: 'PIN_NAME', standard: 'V_IO',
});

// The ECP5's and the MachXO2's: one cell, TRELLIS_IO, by its DIR (Yosys maps IB, OB, OBZ, BB and their PU / PD to it); nextpnr gives the other
// ports theirs.
const TRELLIS_KIND = { INPUT: 'in', OUTPUT: 'tri', BIDIR: 'io' };
const TRELLIS = kit({
  role(c) {
    if (c.type !== 'TRELLIS_IO') return null;
    const t = c.connections.T?.[0], kind = TRELLIS_KIND[c.parameters?.DIR ?? 'INPUT'];
    return { kind: kind === 'tri' && typeof t !== 'number' ? 'out' : kind, pad: 'B', o: 'O' };
  },
  io: { type: 'TRELLIS_IO', name: 'BB', o: 'O', make: (c) => { c.parameters.DIR = 'BIDIR'; if (c.connections.T?.[0] === undefined) { c.connections.T = ['0']; c.port_directions.T = 'input'; } } },
  standard: 'IO_TYPE', padPin: cell => (/^O/.test(cell) ? 'O' : 'B'),
});

// The iCE40's: SB_IO by its PIN_TYPE: its four bits on the left are the output (0000: none; 01xx always on; 10xx, 11xx with an enable), the
// two on the right the input (01: the pin itself; else through a register or a latch).
const ICE40_IO = { SB_IO: ['PACKAGE_PIN', 'D_IN_0', 'D_IN_1'], SB_GB_IO: ['PACKAGE_PIN', 'D_IN_0', 'D_IN_1'], SB_IO_OD: ['PACKAGEPIN', 'DIN0', 'DIN1'] };
const pinType = c => String(c.parameters?.PIN_TYPE ?? '').slice(-6).padStart(6, '0');
const ICE40 = kit({
  whole: true,
  role(c) {
    const pins = ICE40_IO[c.type];
    if (!pins) return null;
    const type = pinType(c), [pad, o, o1] = pins, used = [o, o1].some(p => typeof c.connections[p]?.[0] === 'number');
    if (type.startsWith('0000')) return { kind: 'in', pad, o };
    // (its input used through a register: the pin itself cannot be read of it)
    return { kind: type[0] === '0' ? 'out' : used ? 'io' : 'tri', pad, o, held: used && !type.endsWith('01') };
  },
  io: { type: 'SB_IO', make: (c) => { c.parameters.PIN_TYPE = pinType(c).slice(0, 4) + '01'; } },
  standard: 'IO_STANDARD',
});

export const PAD_CELLS = { xilinx: XILINX, xc7: XC7, trellis: TRELLIS, nexus: NEXUS, ice40: ICE40, gowin: GOWIN, gatemate: GATEMATE };
