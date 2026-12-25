// The warnings of a build of each example on the Spartan-3E Starter Kit (#8997): the port bits the board has no pin for (its
// display's 12, the upper four switches, vga's colours past their first bit), each on a header pin: a display on J1, J2 and J4,
// the ones that take a wire, whatever the order of the ports, the switches beside it on the FX2 connector; vga's, which has no
// display, on J1 and J2. In the order of the ports. The display's bits are the S3A Starter's (test/s3a-header-warnings.mjs)
import { S3A_HEADER_BITS } from './s3a-header-warnings.mjs';
const pinsOf = (id, n) => Array.from({ length: n }, (_, i) => `${id}<${i}>`);
const VGA = ['vga_red<1>', 'vga_red<2>', 'vga_green<1>', 'vga_green<2>', 'vga_blue<1>'];
export const S3E_HEADER_BITS = Object.fromEntries(Object.entries({ ...S3A_HEADER_BITS, 'vga-fpga': VGA }).map(([name, bits]) => {
  const wired = [...pinsOf('j1_io', 4), ...pinsOf('j2_io', 4), ...pinsOf('j4_io', 4)], fx2 = Array.from({ length: 14 }, (_, i) => `FX2_IO${21 + i}`);
  return [name, bits.map(b => [b, (/^sw</.test(b) ? fx2 : wired).shift()])];
}));
export const s3eHeaderWarnings = name => S3E_HEADER_BITS[name].map(([b, pin]) => `${b}: the s3e-starter has no pin for it; it is on the header pin ${pin} (the board's constraints)`);
