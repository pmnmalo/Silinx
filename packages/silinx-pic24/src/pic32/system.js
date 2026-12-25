// silinx-pic24 - the PIC32MX's registers that hold a setting which changes nothing here (#5506, DS61143H tables 4-1, 4-39): the
// bus matrix's, whose partitions of the data memory give a program none of their protection, and the prefetch cache's CHECON.
// The memories' wait states and the cache are not modelled: every access takes the core's own cycles, as from a flash with none.

const BMX = 0x82000, CHECON = 0x84000;

export function defineSystem({ sfrs, device }) {
  sfrs.define('BMXCON', BMX, { reset: 0x001f0042, bits: 0x041f0047 });
  ['BMXDKPBA', 'BMXDUDBA', 'BMXDUPBA'].forEach((name, i) => sfrs.define(name, BMX + 0x10 * (i + 1), { bits: 0xf800 }));
  sfrs.define('BMXDRMSZ', BMX + 0x40, { plain: true, reset: device.ramBytes, bits: 0 });
  sfrs.define('BMXPUPBA', BMX + 0x50, { bits: 0xff800 });
  sfrs.define('BMXPFMSZ', BMX + 0x60, { plain: true, reset: device.flashBytes, bits: 0 });
  sfrs.define('BMXBOOTSZ', BMX + 0x70, { plain: true, reset: device.bootBytes, bits: 0 });
  sfrs.define('CHECON', CHECON, { reset: 7, bits: 0x10337 });
}
