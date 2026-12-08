// @silinx/xc16 (#7815): the PIC24FJ1024GB610's registers' bit fields, as XC16's headers name them (LATAbits.LATA0,
// T1CONbits.TCKPS, IFS0bits.T1IF), from silinx-pic24's own data (the data sheet DS30010074): the ports' pins as the
// emulator implements them (its registers' masks), the interrupts' flag, enable and priority bits by IRQ number, the
// CPU's and the peripherals' control bits at the numbers gb610-names.js gives them (BITS). gen-runtime.mjs writes each
// register's struct; a multi-bit field (TCKPS) has its single bits too (TCKPS0, TCKPS1), as XC16's headers do.
// fields(names, mask) -> { register: [[name, bit, width], …] }; mask(register) is its implemented bits.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const T = (t32, sync) => [['TCS', 1], ...(sync ? [['TSYNC', 2]] : []), ...(t32 ? [['T32', 3]] : []), ['TCKPS', 4, 2], ['TGATE', 6],
  ['TSIDL', 13], ['TON', 15]];
const n3 = [1, 2, 3], n6 = [1, 2, 3, 4, 5, 6];
// the control registers' fields (their bits' numbers BITS's, DS30010074's register tables)
const CONTROL = {
  SR: [['C', 0], ['Z', 1], ['OV', 2], ['N', 3], ['RA', 4], ['IPL', 5, 3], ['DC', 8]],
  CORCON: [['IPL3', 3]],
  INTCON1: [['OSCFAIL', 1], ['STKERR', 2], ['ADDRERR', 3], ['MATHERR', 4], ['NSTDIS', 15]],
  INTCON2: [['SWTRAP', 13], ['DISI', 14], ['GIE', 15]],
  T1CON: T(false, true), T2CON: T(true), T3CON: T(false), T4CON: T(true), T5CON: T(false),
  ...Object.fromEntries(n6.flatMap((n) => [
    [`U${n}MODE`, [['STSEL', 0], ['PDSEL', 1, 2], ['BRGH', 3], ['URXINV', 4], ['ABAUD', 5], ['LPBACK', 6], ['WAKE', 7], ['UEN', 8, 2],
      ['RTSMD', 11], ['IREN', 12], ['USIDL', 13], ['UARTEN', 15]]],
    [`U${n}STA`, [['URXDA', 0], ['OERR', 1], ['FERR', 2], ['PERR', 3], ['RIDLE', 4], ['ADDEN', 5], ['URXISEL', 6, 2], ['TRMT', 8],
      ['UTXBF', 9], ['UTXEN', 10], ['UTXBRK', 11], ['UTXISEL0', 13], ['UTXINV', 14], ['UTXISEL1', 15]]],
  ])),
  ...Object.fromEntries(n3.flatMap((n) => [
    [`SPI${n}CON1L`, [['MSTEN', 5], ['CKP', 6], ['CKE', 8], ['SMP', 9], ['MODE16', 10], ['MODE32', 11], ['SPIEN', 15]]],
    [`SPI${n}STATL`, [['SPIRBF', 0], ['SPITBF', 1], ['SPITBE', 3], ['SPIRBE', 5], ['SPIROV', 6], ['SPIBUSY', 11]]],
    [`I2C${n}CONL`, [['SEN', 0], ['RSEN', 1], ['PEN', 2], ['RCEN', 3], ['ACKEN', 4], ['ACKDT', 5], ['I2CEN', 15]]],
    [`I2C${n}STAT`, [['TBF', 0], ['RBF', 1], ['TRSTAT', 14], ['ACKSTAT', 15]]],
  ])),
  AD1CON1: [['DONE', 0], ['SAMP', 1], ['ASAM', 2], ['MODE12', 10], ['ADON', 15]],
};

/** Every register's fields, by its name: [name, bit, width] in bit order (a multi-bit field's single bits too, but
 *  where a fourth element, false, says XC16's header has none). */
export function fields(names, mask) {
  const out = {};
  const add = (reg, f) => { (out[reg] ||= []).push(f); };
  // the ports: one field per implemented pin (TRISA0, RA0, LATA0, ODCA0; ANSA6 where the pin is analog)
  for (const p of 'ABCDEFG') for (let i = 0; i < 16; i++) {
    if (mask(`TRIS${p}`) >> i & 1) for (const [r, f] of [['TRIS', 'TRIS'], ['PORT', 'R'], ['LAT', 'LAT'], ['ODC', 'ODC']]) add(`${r}${p}`, [`${f}${p}${i}`, i, 1]);
    if (`ANS${p}` in names.REGISTERS && mask(`ANS${p}`) >> i & 1) add(`ANS${p}`, [`ANS${p}${i}`, i, 1]);
  }
  // the interrupts: IRQ n's flag IFS(n/16) bit n%16, its enable IEC's, its priority IPC(n/4) bits 4(n%4) to 4(n%4)+2
  for (const [n, name] of Object.entries(names.IRQ_NAMES).map(([n, v]) => [Number(n), v])) {
    add(`IFS${n >> 4}`, [`${name}IF`, n & 15, 1]);
    add(`IEC${n >> 4}`, [`${name}IE`, n & 15, 1]);
    // (the IOC interrupt's priority without its single bits in XC16's header: IOCIP, no IOCIP0)
    add(`IPC${n >> 2}`, [`${name}IP`, 4 * (n & 3), 3, ...(name === 'IOC' ? [false] : [])]);
  }
  for (const [reg, fs] of Object.entries(CONTROL)) for (const [name, bit, width = 1] of fs) add(reg, [name, bit, width]);
  for (const fs of Object.values(out)) fs.sort((a, b) => a[1] - b[1]);
  return out;
}

/** A register's struct and its SFR, as XC16's headers declare them: REGbits (a multi-bit field's single bits in a second
 *  struct of a union, name0, name1…; the unused bits unnamed). */
export function struct(reg, fs) {
  const run = (list, pad) => {
    const lines = []; let at = 0;
    for (const [n, b, w] of list) {
      if (b > at) lines.push(`${pad}unsigned :${b - at};`);
      lines.push(`${pad}unsigned ${n}:${w};`); at = b + w;
    }
    return lines;
  };
  const wide = fs.filter(([, , w, singles]) => w > 1 && singles !== false);
  const T = `${reg}BITS`;
  const body = !wide.length ? run(fs, '  ') : ['  union {', '    struct {', ...run(fs, '      '), '    };', '    struct {',
    ...run(wide.flatMap(([n, b, w]) => Array.from({ length: w }, (_, i) => [`${n}${i}`, b + i, 1])), '      '), '    };', '  };'];
  return [`${wide.length ? '__extension__ ' : ''}typedef struct tag${T} {`, ...body, `} ${T};`,
    `extern volatile ${T} ${reg}bits __attribute__((__sfr__));`];
}

/** The device's fields from silinx-pic24 in the repository at repo: its names (gb610-names.js), its emulator's masks. */
export async function deviceFields(repo) {
  // (as file URLs: a Windows path, D:\…, is no URL the ESM loader takes)
  const at = (f) => pathToFileURL(path.join(repo, 'packages/silinx-pic24/src', f)).href;
  const names = await import(at('gb610-names.js'));
  const { Pic24Node } = await import(at('index.js'));
  const mcu = new Pic24Node().mcu;
  return fields(names, (r) => mcu.regs.get(names.REGISTERS[r])?.mask ?? 0);
}
