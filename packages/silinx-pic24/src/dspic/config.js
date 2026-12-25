// silinx-pic24/dspic - the dsPIC33EP512MU810's configuration words read (#5506, DS70616G tables 29-1 and 29-2): eight bytes
// from 0xF80004, not in the flash; an erased one reads as all ones (its defaults: the FRC over FRCDIV, the watchdog on, the JTAG port on).

const CONFIG_WORDS = { FGS: 0xf80004, FOSCSEL: 0xf80006, FOSC: 0xf80008, FWDT: 0xf8000a, FPOR: 0xf8000c, FICD: 0xf8000e, FAS: 0xf80010, FUID0: 0xf80012 };
/** The FRC at its nominal frequency, the clock's sources by FNOSC (register 9-1). */
export const FRC_HZ = 7.37e6, LPRC_HZ = 32768, SOSC_HZ = 32768;
export const SOURCES = ['FRC', 'FRCPLL', 'PRI', 'PRIPLL', 'SOSC', 'LPRC', 'FRCDIV16', 'FRCDIV'];

/** The PLL's output (Hz) from its input, by CLKDIV and PLLFBD (equation 9-2), with its input's and its VCO's frequencies. */
export function pllHz(input, clkdiv, pllfbd) {
  const ref = input / ((clkdiv & 0x1f) + 2), vco = ref * ((pllfbd & 0x1ff) + 2);
  return { ref, vco, out: vco / (2 * (((clkdiv >> 6) & 3) + 1)) };
}

/** As config.js's readConfig: { words, oscillator: { source, fosc, fcy } at the reset, watchdog ('on', 'software'), jtag, warnings }. primaryHz:
 *  the Explorer 16/32's 8 MHz crystal by default. */
export function readMu810Config(progWord, { primaryHz = 8e6 } = {}) {
  const words = {};
  for (const [name, addr] of Object.entries(CONFIG_WORDS)) words[name] = progWord(addr) & 0xff;
  const source = SOURCES[words.FOSCSEL & 7], pll = (hz) => pllHz(hz, 0x3040, 0x0030).out;
  const fosc = { FRC: FRC_HZ, FRCPLL: pll(FRC_HZ), PRI: primaryHz, PRIPLL: pll(primaryHz), SOSC: SOSC_HZ, LPRC: LPRC_HZ, FRCDIV16: FRC_HZ / 16, FRCDIV: FRC_HZ }[source];
  return { words, oscillator: { source, fosc, fcy: fosc / 2 }, watchdog: words.FWDT & 0x80 ? 'on' : 'software', jtag: (words.FICD & 0x20) !== 0, warnings: [] };
}
