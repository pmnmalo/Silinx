// @silinx/xc16 (#5938): the PIC24FJ1024GB610's configuration words for #pragma config, Silinx's own table (its data
// sheet's fields: each word's settings, their bits and their values by the names XC16 gives them, the aliases too), written
// as the file XC16's cc1 reads (gcc/config/mchp-cci/cci.c: <the database's folder>/config/<device>/configuration.data;
// its format, version 0001: a CWORD record per word, its address, the bits it has, its value where a program sets none;
// a CSETTING per setting, its bits; a CVALUE per value, its bits) in dist/xc16/bin/config/24FJ1024GB610/. cc1 writes a
// word a program's #pragma config sets (.config_<setting>, at its address), the others left erased. The single
// partition's words (the board's: FBTSEQ, the dual partition's, not there). Checked against XC16's own builds: every
// value of every setting (build/oracle-config/, build/oracle-config.json).
// The dsPIC33EP512MU810's bytes (#11044): mu810.mjs's CONFIG, checked against XC16's own builds too (#11730,
// test/fixtures/dspic33-config-xc16.json).
//   usage: node config.mjs <dist folder>
import fs from 'node:fs';
import path from 'node:path';
import { MU810, CONFIG as MU810_CONFIG } from './mu810.mjs';

// word -> [address, its default (an erased word's, 24 bits, but FSEC's upper byte and FBSLIM's bits over BSLIM's: zeros,
// as XC16's), its settings]: [name, low bit, width, { value name: its field's value }, description]
const on = (zero, one) => ({ [zero]: 0, [one]: 1 });
export const CONFIG = {
  FSEC: [0xabf00, 0xffff, [
    ['BWRP', 0, 1, on('ON', 'OFF'), 'Boot Segment Write-Protect'],
    ['BSS', 1, 2, { HIGH: 0, BSS_HI: 0, STNDRD: 2, BSS_STD: 2, DISABLED: 3, BSS_OFF: 3 }, 'Boot Segment Code-Protect Level'],
    ['BSEN', 3, 1, on('ON', 'OFF'), 'Boot Segment Control'],
    ['GWRP', 5, 1, on('ON', 'OFF'), 'General Segment Write-Protect'],
    ['GSS', 6, 2, { HIGH: 0, GSS_HI: 0, STNDRD: 2, GSS_STD: 2, DISABLED: 3, GSS_OFF: 3 }, 'General Segment Code-Protect Level'],
    ['CWRP', 8, 1, on('ON', 'OFF'), 'Configuration Segment Write-Protect'],
    ['CSS', 9, 3, { HIGH: 0, CSS_HI: 0, ENHNCD: 4, CSS_ENH: 4, STNDRD: 6, CSS_STD: 6, DISABLED: 7, CSS_DIS: 7 }, 'Configuration Segment Code-Protect Level'],
    ['AIVTDIS', 15, 1, { ON: 0, AIVTDIS_ENABLE: 0, OFF: 1, AIVTDIS_DISABLE: 1 }, 'Alternate Interrupt Vector Table'],
  ]],
  FBSLIM: [0xabf10, 0x1fff, [['BSLIM', 0, 13, {}, 'Boot Segment Flash Page Address Limit']]],
  FOSCSEL: [0xabf18, 0xffffff, [
    ['FNOSC', 0, 3, { FRC: 0, FRCPLL: 1, PRI: 2, PRIPLL: 3, SOSC: 4, LPRC: 5, DCO: 6, OSCFDIV: 7 }, 'Oscillator Source Selection'],
    ['PLLMODE', 3, 4, { PLL96DIV1: 0, PLL96DIV2: 1, PLL96DIV3: 2, PLL96DIV4: 3, PLL96DIV5: 4, PLL96DIV6: 5, PLL96DIV8: 6, PLL96DIV12: 7,
      PLL4X: 12, PLL6X: 13, PLL8X: 14, DISABLED: 15 }, 'PLL Mode Selection'],
    ['IESO', 7, 1, on('OFF', 'ON'), 'Two-speed Oscillator Start-up'],
  ]],
  FOSC: [0xabf1c, 0xffffff, [
    ['POSCMD', 0, 2, { EC: 0, XT: 1, HS: 2, NONE: 3 }, 'Primary Oscillator Mode Select'],
    ['OSCIOFCN', 2, 1, on('ON', 'OFF'), 'OSC2 Pin Function'],
    ['SOSCSEL', 3, 1, on('OFF', 'ON'), 'SOSC Power Selection'],
    ['PLLSS', 4, 1, on('PLL_FRC', 'PLL_PRI'), 'PLL Secondary Selection'],
    ['IOL1WAY', 5, 1, on('OFF', 'ON'), 'Peripheral Pin Select Configuration'],
    ['FCKSM', 6, 2, { CSECME: 0, CSECMD: 1, CSDCMD: 2 }, 'Clock Switching and Monitor Selection'],
  ]],
  FWDT: [0xabf20, 0xffffff, [
    ['WDTPS', 0, 4, Object.fromEntries([...Array(16).keys()].map((i) => [`PS${2 ** i}`, i])), 'Watchdog Timer Postscaler'],
    ['FWPSA', 4, 1, on('PR32', 'PR128'), 'Watchdog Timer Prescaler'],
    ['FWDTEN', 5, 2, { OFF: 0, ON_DIS_SLEEP: 1, NOSLP: 1, ON_SWDTEN: 2, SWON: 2, ON: 3 }, 'Watchdog Timer Enable'],
    ['WINDIS', 7, 1, on('ON', 'OFF'), 'Windowed Watchdog Timer Disable'],
    ['WDTWIN', 8, 2, { WIN75: 0, PS75_0: 0, WIN50: 1, PS50_0: 1, WIN37: 2, PS37_5: 2, WIN25: 3, PS25_0: 3 }, 'Watchdog Window Select'],
    ['WDTCMX', 11, 1, on('LPRC', 'WDTCLK'), 'WDT MUX Source Select'],
    ['WDTCLK', 13, 2, { SYSCLK: 0, SOSC: 1, FRC: 2, LPRC: 3 }, 'WDT Clock Source Select'],
  ]],
  FPOR: [0xabf24, 0xffffff, [
    ['BOREN', 0, 2, { OFF: 0, SBOREN: 1, SWC: 1, NO_SLEEP: 2, BOREN_NOSLP: 2, ON: 3 }, 'Brown Out Enable'],
    ['LPCFG', 2, 1, on('ON', 'OFF'), 'Low power regulator control'],
    ['DNVPEN', 3, 1, on('DISABLE', 'ENABLE'), 'Downside Voltage Protection Enable'],
  ]],
  FICD: [0xabf28, 0xffffff, [
    ['ICS', 0, 2, { NONE: 0, PGD3: 1, PGX3: 1, PGD2: 2, PGX2: 2, PGD1: 3, PGX1: 3, ICS_PGX1: 3 }, 'Emulator Pin Placement Select'],
    ['JTAGEN', 5, 1, on('OFF', 'ON'), 'JTAG Port Enable'],
    ['BTSWP', 15, 1, on('ON', 'OFF'), 'BOOTSWP Instruction Enable'],
  ]],
  FDEVOPT1: [0xabf2c, 0xffffff, [
    ['ALTCMPI', 1, 1, on('ENABLE', 'DISABLE'), 'Alternate Comparator Input Enable'],
    ['TMPRPIN', 2, 1, on('ON', 'OFF'), 'Tamper Pin Enable'],
    ['SOSCHP', 3, 1, on('OFF', 'ON'), 'SOSC High Power Enable'],
    ['ALTVREF', 4, 1, on('ALTVREFDIS', 'ALTREFEN'), 'Alternate Voltage Reference Location Enable'],
  ]],
  FBOOT: [0x801800, 0xffffff, [['BTMODE', 0, 2, { DUALPROT: 1, DUAL: 2, SINGLE: 3 }, 'Boot Mode Configuration']]],
};

const hex = (n) => n.toString(16).toUpperCase().padStart(8, '0');
/** The configuration.data file of the table: XC16's cc1's format, version 0001. */
export function configurationData(table = CONFIG) {
  const lines = ['Configuration Word Definitions: 0001'];
  for (const [, [address, def, settings]] of Object.entries(table)) {
    const bits = settings.reduce((m, [, at, w]) => m | ((1 << w) - 1) << at, 0);
    lines.push(`CWORD:${hex(address)}:${hex(bits)}:${hex(def)}`);
    for (const [name, at, w, values, description] of settings) {
      lines.push(`CSETTING:${hex(((1 << w) - 1) << at)}:${name}:${description}`);
      for (const [v, n] of Object.entries(values)) lines.push(`CVALUE:${hex(n << at)}:${v}:${description}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] === import.meta.filename) {
  for (const [device, table] of [['24FJ1024GB610', CONFIG], [MU810.name, MU810_CONFIG]]) {
    const dir = path.join(path.resolve(process.argv[2]), 'xc16/bin/config', device);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'configuration.data'), configurationData(table));
    console.log(`${device}/configuration.data: ${Object.keys(table).length} words, ${Object.values(table).reduce((n, [, , s]) => n + s.length, 0)} settings`);
  }
}
