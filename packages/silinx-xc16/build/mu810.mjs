// @silinx/xc16 (#11044): the dsPIC33EP512MU810 for the package's runtime (gen-runtime.mjs) and its #pragma config table
// (config.mjs): its registers and their bit fields (mu810-registers.txt), its interrupts' and traps' vectors, its memory,
// its configuration bytes, from its data sheet (DS70616G). Silinx's own; the vectors', the settings' and their values' names
// are XC16's, for a program to be built by either.
import fs from 'node:fs';

/** The registers and their fields: { registers: { name: address }, fields: { name: [[field, bit, width], …] in bit order } }. */
export function readRegisters(text) {
  const registers = {}, fields = {};
  for (const [i, line] of text.split('\n').entries()) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [name, address, ...rest] = line.trim().split(/\s+/);
    if (!/^[A-Z][A-Z0-9]*$/.test(name) || !/^[0-9A-F]{4}$/.test(address ?? '') || name in registers) throw new Error(`line ${i + 1}: not a register: ${line}`);
    registers[name] = parseInt(address, 16);
    let at = 0;
    const list = rest.map((f) => {
      const m = /^([A-Z][A-Z0-9_]*):(\d+)(?:\+(\d+))?$/.exec(f);
      const bit = Number(m?.[2]), width = Number(m?.[3] ?? 1);
      if (!m || bit < at || bit + width > 16) throw new Error(`line ${i + 1}: ${name}: not a field: ${f}`);
      at = bit + width;
      return [m[1], bit, width];
    });
    if (list.length) fields[name] = list;
  }
  return { registers, fields };
}
const read = readRegisters(fs.readFileSync(new URL('./mu810-registers.txt', import.meta.url), 'utf8'));
export const REGISTERS = read.registers;
export const FIELDS = read.fields;

/** The interrupts' names by IRQ number, their flags' (T1 for T1IF): IRQ n's flag is IFS(n / 16)'s bit n % 16. */
export const IRQ_NAMES = Object.fromEntries(Object.entries(FIELDS).filter(([r]) => /^IFS\d$/.test(r))
  .flatMap(([r, list]) => list.map(([f, bit]) => [16 * Number(r.slice(3)) + bit, f.replace(/IF$/, '')])));
/** The IRQs' count (table 7-1), and the vector of the first. */
export const IRQS = 246, irqVector = (n) => 0x14 + 2 * n;
// (the vectors XC16 names otherwise than the flag)
const VECTOR_NAME = { CM: 'CM1', RTC: 'RTCC', PSEM: 'PWMSpEventMatch', PSESM: 'PWMSecSpEventMatch', C1RX: 'C1RxRdy', C2RX: 'C2RxRdy',
  C1TX: 'C1TxReq', C2TX: 'C2TxReq', ...Object.fromEntries([1, 2, 3, 4].flatMap((n) => [[`U${n}E`, `U${n}Err`], [`SPI${n}E`, `SPI${n}Err`]])) };
/** The vectors a program names (its handlers' labels) -> program address: the traps' (figure 7-1), the interrupts'. */
export const VECTORS = {
  __OscillatorFail: 0x04, __AddressError: 0x06, __HardTrapError: 0x08, __StackError: 0x0a, __MathError: 0x0c, __DMACError: 0x0e, __SoftTrapError: 0x10,
  ...Object.fromEntries(Object.entries(IRQ_NAMES).map(([n, name]) => [`__${VECTOR_NAME[name] ?? name}Interrupt`, irqVector(Number(n))])),
};

const on = (zero, one) => ({ [zero]: 0, [one]: 1 });
const powers = (prefix, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${2 ** i}`, i]));
/** The configuration bytes (tables 29-1 and 29-2), as config.mjs's CONFIG has the PIC24's words: [address, its bits where a program that
 *  sets the word leaves them out, settings]. The names, the values and those bits are XC16 v2.10's, by its own builds (#11730): the
 *  segments' keys and JTAGEN 0 there, not the erased byte's ones. */
export const CONFIG = {
  FGS: [0xf80004, 0xffffcf, [
    ['GWRP', 0, 1, on('ON', 'OFF'), 'General Segment Write-Protect'],
    ['GSS', 1, 1, on('ON', 'OFF'), 'General Segment Code-Protect'],
    ['GSSK', 4, 2, { OFF: 0, ON: 3 }, 'General Segment Key'],
  ]],
  FOSCSEL: [0xf80006, 0xffffff, [
    ['FNOSC', 0, 3, { FRC: 0, FRCPLL: 1, PRI: 2, PRIPLL: 3, SOSC: 4, LPRC: 5, FRCDIV16: 6, FRCDIVN: 7 }, 'Initial Oscillator Source Selection'],
    ['IESO', 7, 1, on('OFF', 'ON'), 'Two-speed Oscillator Start-up'],
  ]],
  FOSC: [0xf80008, 0xffffff, [
    ['POSCMD', 0, 2, { EC: 0, XT: 1, HS: 2, NONE: 3 }, 'Primary Oscillator Mode Select'],
    ['OSCIOFNC', 2, 1, on('ON', 'OFF'), 'OSC2 Pin Function'],
    ['IOL1WAY', 5, 1, on('OFF', 'ON'), 'Peripheral Pin Select Configuration'],
    ['FCKSM', 6, 2, { CSECME: 0, CSECMD: 1, CSDCMD: 2 }, 'Clock Switching Mode'],
  ]],
  FWDT: [0xf8000a, 0xffffff, [
    ['WDTPOST', 0, 4, powers('PS', 16), 'Watchdog Timer Postscaler'],
    ['WDTPRE', 4, 1, on('PR32', 'PR128'), 'Watchdog Timer Prescaler'],
    ['PLLKEN', 5, 1, on('OFF', 'ON'), 'PLL Lock Wait Enable'],
    ['WINDIS', 6, 1, on('ON', 'OFF'), 'Watchdog Timer Window'],
    ['FWDTEN', 7, 1, on('OFF', 'ON'), 'Watchdog Timer Enable'],
  ]],
  FPOR: [0xf8000c, 0xffffff, [
    ['FPWRT', 0, 3, Object.fromEntries([1, 2, 4, 8, 16, 32, 64, 128].map((ms, i) => [`PWR${ms}`, i])), 'Power-on Reset Timer Value (PWR1: none)'],
    ['BOREN', 3, 1, on('OFF', 'ON'), 'Brown-out Reset Enable'],
    ['ALTI2C1', 4, 1, on('ON', 'OFF'), 'Alternate Pins for I2C1'],
    ['ALTI2C2', 5, 1, on('ON', 'OFF'), 'Alternate Pins for I2C2'],
  ]],
  FICD: [0xf8000e, 0xffffdf, [
    ['ICS', 0, 2, { NONE: 0, PGD3: 1, PGD2: 2, PGD1: 3 }, 'Debugger Pins Select'],
    ['RSTPRI', 2, 1, on('AF', 'PF'), 'Reset Target Vector Select'],
    ['JTAGEN', 5, 1, on('OFF', 'ON'), 'JTAG Port Enable'],
  ]],
  FAS: [0xf80010, 0xffffcf, [
    ['AWRP', 0, 1, on('ON', 'OFF'), 'Auxiliary Segment Write-Protect'],
    ['APL', 1, 1, on('ON', 'OFF'), 'Auxiliary Segment Code-Protect'],
    ['APLK', 4, 2, { OFF: 0, ON: 3 }, 'Auxiliary Segment Key'],
  ]],
  FUID0: [0xf80012, 0xffff, [['UID0', 0, 8, {}, 'User Unit ID Byte 0']]],
};

/** The device as gen-runtime.mjs takes one (its RAM, the Y data space's and the DMA's parts of it: figure 4-3). */
export const MU810 = {
  name: '33EP512MU810', macro: '__dsPIC33EP512MU810__', sheet: 'DS70616G', issue: '#11044', map: 'figures 4-1 and 4-3',
  registers: Object.entries(REGISTERS).sort((a, b) => a[1] - b[1]), fields: FIELDS, vectors: VECTORS, ivtEnd: irqVector(IRQS),
  note: `AD2CSSL and AD2CON4 are at 0x0370 and 0x0372, ADC1's offsets, where MPLAB X has them too; the data sheet's register map prints\n   0x0270 and 0x0272.`,
  code: [0x000200, 0x055800], ram: [0x1000, 0xdfff], yData: [0x9000, 0xdfff], dma: [0xd000, 0xdfff], config: Object.fromEntries(Object.entries(CONFIG).map(([k, [a]]) => [k, a])),
};
