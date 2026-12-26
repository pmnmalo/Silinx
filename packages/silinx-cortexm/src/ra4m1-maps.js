// silinx-cortexm - the RA4M1's map (#10124: the Arduino Uno R4's R7FA4M1AB): its pins, its blocks' addresses and module
// stop bits, the events the ICU links to the NVIC, the GPTs', SCIs', SPIs' and IICs' pins by their function's number (PmnPFS.PSEL).

const range = (port, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `P${port}${String(from + i).padStart(2, '0')}`);
/** The part's I/O pins on the ports the board's package brings out. */
export const RA4M1_PINS = [
  ...range(0, 0, 4), ...range(0, 10, 15), ...range(1, 0, 13), ...range(2, 0, 1), ...range(2, 4, 6), ...range(2, 12, 15),
  ...range(3, 0, 4), ...range(4, 0, 2), ...range(4, 7, 11), ...range(5, 0, 2), ...range(9, 14, 15),
];

/** The interrupts the ICU gives the NVIC: IELSR0 to IELSR31. */
export const LINKS = 32;

/** The events, by the number IELSRn.IELS selects. */
export const EVENTS = { AGT0_INT: 30, AGT0_COMPARE_A: 31, AGT0_COMPARE_B: 32, AGT1_INT: 33, AGT1_COMPARE_A: 34, AGT1_COMPARE_B: 35 };
[[0, 152], [1, 158], [2, 163], [9, 168]].forEach(([n, at]) => ['RXI', 'TXI', 'TEI', 'ERI'].forEach((e, k) => { EVENTS[`SCI${n}_${e}`] = at + k; }));
['CAPTURE_COMPARE_A', 'CAPTURE_COMPARE_B', 'COMPARE_C', 'COMPARE_D', 'COMPARE_E', 'COMPARE_F', 'COUNTER_OVERFLOW', 'COUNTER_UNDERFLOW']
  .forEach((e, k) => { for (let n = 0; n < 8; n++) EVENTS[`GPT${n}_${e}`] = 0x57 + 8 * n + k; });   // (table 13.4)

EVENTS.ADC0_SCAN_END = 0x29;
for (const n of [0, 1]) ['SPRI', 'SPTI', 'SPII', 'SPEI', 'SPTEND'].forEach((e, k) => { EVENTS[`SPI${n}_${e}`] = 0xad + 5 * n + k; });
for (const n of [0, 1]) ['RXI', 'TXI', 'TEI', 'EEI'].forEach((e, k) => { EVENTS[`IIC${n}_${e}`] = 0x35 + 5 * n + k; });   // (0x39: IIC0's wakeup)

/** The ADC's channels on the package's pins: AN000 to AN010, AN016 to AN022. */
export const AN = { ...range(0, 0, 4), ...Object.fromEntries(range(0, 10, 15).map((p, k) => [5 + k, p])), ...Object.fromEntries([...range(5, 0, 2), 'P103', 'P102', 'P101', 'P100'].map((p, k) => [16 + k, p])) };
export const ADC = { name: 'ADC0', base: 0x4005c000, stop: { reg: 'MSTPCRD', bit: 16 } };

/** A module's stop bit: { reg: 'MSTPCRB'…, bit } (1: stopped). */
export const SCI = [0, 1, 2, 9].map((n) => ({ name: `SCI${n}`, base: 0x40070000 + 0x20 * n, stop: { reg: 'MSTPCRB', bit: 31 - n } }));
export const AGT = [0, 1].map((n) => ({ name: `AGT${n}`, index: n, base: 0x40084000 + 0x100 * n, stop: { reg: 'MSTPCRD', bit: 3 - n } }));
export const SPI = [0, 1].map((n) => ({ name: `SPI${n}`, base: 0x40072000 + 0x100 * n, stop: { reg: 'MSTPCRB', bit: 19 - n } }));
export const IIC = [0, 1].map((n) => ({ name: `IIC${n}`, base: 0x40053000 + 0x100 * n, stop: { reg: 'MSTPCRB', bit: 9 - n } }));
/** The general PWM timers: GPT320 and GPT321 (channels 0 and 1) of 32 bits, GPT162 to GPT167 of 16. */
export const GPT = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({ name: `GPT${n}`, index: n, bits: n < 2 ? 32 : 16, base: 0x40078000 + 0x100 * n, stop: { reg: 'MSTPCRD', bit: n < 2 ? 5 : 6 } }));

/** The blocks not modelled yet: name, base, size, their stop bit's register and bit when known. */
export const OTHER = [
  ['DMAC', 0x40005000, 0x200], ['DTC', 0x40005400, 0x20], ['ELC', 0x40041000, 0x100], ['RTC', 0x40044000, 0x100],
  ['WDT', 0x40044200, 0x10], ['IWDT', 0x40044400, 0x10], ['CAC', 0x40044600, 0x10], ['CAN0', 0x40050000, 0x1000],
  ['DOC', 0x40054100, 0x10],
  ['DAC', 0x4005e000, 0x10], ['CRC', 0x40074000, 0x10],
  ['POEG', 0x40042000, 0x200], ['GPT_OPS', 0x40078ff0, 0x10],
  ['KINT', 0x40080000, 0x10], ['CTSU', 0x40081000, 0x20], ['SLCDC', 0x40082000, 0x140], ['ACMPLP', 0x40085e00, 0x10],
  ['OPAMP', 0x40086000, 0x20], ['USBFS', 0x40090000, 0x500], ['DAC8', 0x4009e000, 0x10],
];

// the pins' functions (19's tables): pin -> { PSEL: [block, signal] }. A GPT's outputs GTIOCnA and GTIOCnB: PSEL 3;
// an SCI's pins: PSEL 4 (SCI0, SCI2, and SCI1's few) or 5 (SCI1, SCI9, and SCI2's few)
const PSEL = {};
const f = (pin, n, block, signal) => { (PSEL[pin] ??= {})[n] = [block, signal]; };
for (const [port, from, list] of [[1, 0, '5B 5A 2B 2A 1B 1A 0B 0A 0B 1A 1B 3A 3B'], [2, 4, '4B 4A'], [2, 12, '0B 0A'], [3, 0, '0A 4B 4A 7B 7A'], [4, 0, '6A 6B'],
  [4, 8, '5B 5A 6B 6A'], [5, 0, '2A 2B 3B']]) list.split(' ').forEach((s, k) => f(`P${port}${String(from + k).padStart(2, '0')}`, 3, `GPT${s[0]}`, s[1]));
[['P411', 'TXD'], ['P410', 'RXD'], ['P205', 'TXD'], ['P206', 'RXD'], ['P104', 'RXD'], ['P101', 'TXD'], ['P100', 'RXD']].forEach(([p, s]) => f(p, 4, 'SCI0', s));
[['P302', 'TXD'], ['P301', 'RXD'], ['P112', 'TXD']].forEach(([p, s]) => f(p, 4, 'SCI2', s));
f('P102', 5, 'SCI2', 'TXD');
[['P401', 'TXD'], ['P402', 'RXD'], ['P213', 'TXD'], ['P212', 'RXD'], ['P501', 'TXD'], ['P502', 'RXD']].forEach(([p, s]) => f(p, 5, 'SCI1', s));
[['P409', 'TXD'], ['P408', 'RXD'], ['P109', 'TXD'], ['P110', 'RXD']].forEach(([p, s]) => f(p, 5, 'SCI9', s));
// the SPIs' pins, PSEL 6: SPI0's (A in the manual's names) and SPI1's (B)
for (const [port, from, list] of [[1, 0, '0MISO 0MOSI 0RSPCK 0SSL0 0SSL1 0SSL2 0SSL3'], [1, 8, '1SSL0 1MOSI 1MISO 1RSPCK 1SSL0'], [2, 4, '1RSPCK 1SSL0 1SSL1'], [3, 0, '1SSL1 1SSL2 1SSL3'],
  [4, 7, '1SSL3'], [4, 10, '0MISO 0MOSI']]) list.split(' ').forEach((s, k) => f(`P${port}${String(from + k).padStart(2, '0')}`, 6, `SPI${s[0]}`, s.slice(1)));
// the IICs' pins, PSEL 7
[['P204', 0, 'SCL'], ['P400', 0, 'SCL'], ['P408', 0, 'SCL'], ['P401', 0, 'SDA'], ['P407', 0, 'SDA'], ['P100', 1, 'SCL'], ['P205', 1, 'SCL'], ['P101', 1, 'SDA'], ['P206', 1, 'SDA']]
  .forEach(([p, n, s]) => f(p, 7, `IIC${n}`, s));
export { PSEL };
