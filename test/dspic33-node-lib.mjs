// A dsPIC33EP512MU810's programs for the bench's tests (#5506), assembled by silinx-pic24's test assembler: a .hex with its
// configuration words (the watchdog and the JTAG port off, the rest erased: Fcy 3.685 MHz).
import { writeHex } from '../packages/silinx-pic24/src/index.js';
import { dspAssemble } from '../packages/silinx-pic24/src/dspic/index.js';

const END = ':00000001FF\n';
/** A program's .hex: `lines` from `main`. */
export function dspicHex(lines) {
  const { words } = dspAssemble(['goto main', '.org 0x200', 'main: mov #0x1000, w15', ...lines]);
  return [writeHex(words), writeHex([0x7f], 0xf8000a), writeHex([0xdf], 0xf8000e)].map((h) => h.replace(END, '')).join('') + END;
}
const reg = (a, v) => [`mov #0x${v.toString(16)}, w0`, `mov w0, 0x${a.toString(16)}`];
const send = (v, rs) => [`mov #${rs}, w1`, `mov #${v}, w0`, 'call put'];
const text = (s) => [...s].flatMap((c) => send(c.charCodeAt(0), 1));

/** Its LCD written; then D4 (RA1) lit, D3 (RA0) while S3 (RD6) is pressed, D5 (RA2) as RD13 is from outside. */
export const showHex = () => dspicHex([
  'clr 0x0e0e', 'clr 0x0e3e', 'clr 0x0e4e', 'clr 0x0e1e', 'clr 0x0e00', 'clr 0x0e04', 'bset 0x0e04, #1',
  ...reg(0x60c, 1), ...reg(0x602, 0x0200 | (15 << 2)), ...reg(0x600, 0x8300),
  ...send(0x38, 0), ...send(0x0c, 0), ...send(6, 0), ...send(1, 0), ...text('Silinx dsPIC33'), ...send(0xc0, 0), ...text('Explorer 16/32'),
  'loop: btss 0x0e32, #6', 'bset 0x0e04, #0', 'btsc 0x0e32, #6', 'bclr 0x0e04, #0',
  'btss 0x0e32, #13', 'bclr 0x0e04, #2', 'btsc 0x0e32, #13', 'bset 0x0e04, #2', 'bra loop',
  // (a read gives the cycle before's byte: two, the second the flag)
  'put: clr 0x0604', 'busy: call wait', 'mov 0x0608, w2', 'call wait', 'mov 0x0608, w2', 'btsc w2, #7', 'bra busy', 'call wait',
  'mov w1, 0x0604', 'mov w0, 0x0608', 'return', 'wait: btsc 0x0603, #7', 'bra wait', 'return',
]);

/** Each character received on UART2 (the USB-UART's RF4) sent back on RF5, at 9600 baud. */
export const echoHex = () => dspicHex([...reg(0x692, 0x0300), ...reg(0x6c6, 100), ...reg(0x238, 23), ...reg(0x230, 0x8000), ...reg(0x232, 0x0400),
  'l: btss 0x0232, #0', 'bra l', 'mov 0x0236, w0', 'mov w0, 0x0234', 'bra l']);
