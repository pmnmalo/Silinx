// silinx-pic24 - the PIC32MX's bus matrix and prefetch cache (#5506, DS61143H tables 4-1, 4-39): of BMXCON the bus errors'
// enables of the program's data and instructions (DS61115E, register 3-1); the other settings change nothing here, the
// partitions of the data memory giving a program none of their protection.
// The memories' wait states and the cache are not modelled: every access takes the core's own cycles, as from a flash with none.

const BMX = 0x82000, CHECON = 0x84000, BMXERRDS = 0x20000, BMXERRIS = 0x10000;

export function defineSystem({ sfrs, bus, device }) {
  const con = sfrs.define('BMXCON', BMX, { reset: 0x001f0042, bits: 0x041f0047 });
  bus.raises = (fetch) => (con.value & (fetch ? BMXERRIS : BMXERRDS)) !== 0;
  ['BMXDKPBA', 'BMXDUDBA', 'BMXDUPBA'].forEach((name, i) => sfrs.define(name, BMX + 0x10 * (i + 1), { bits: 0xf800 }));
  sfrs.define('BMXDRMSZ', BMX + 0x40, { plain: true, reset: device.ramBytes, bits: 0 });
  sfrs.define('BMXPUPBA', BMX + 0x50, { bits: 0xff800 });
  sfrs.define('BMXPFMSZ', BMX + 0x60, { plain: true, reset: device.flashBytes, bits: 0 });
  sfrs.define('BMXBOOTSZ', BMX + 0x70, { plain: true, reset: device.bootBytes, bits: 0 });
  sfrs.define('CHECON', CHECON, { reset: 7, bits: 0x10337 });
}
