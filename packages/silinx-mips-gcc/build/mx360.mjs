// @silinx/mips-gcc (#11103): the PIC32MX360F512L as the package's generator takes it (gen-runtime.mjs): its registers and
// their fields (mx360-registers.txt, from its data sheet DS61143H), its memories (section 4, figure 4-3 and the
// configuration words' addresses, table 4-41), its interrupts' numbers and vectors (table 7-1). The names a C program uses
// for them follow XC32's usual ones, as Microchip's family manuals write them in their examples (LATACLR, T1CONbits.ON,
// __ISR(_TIMER_1_VECTOR, ipl3)), so that a program written for XC32 builds; no file of XC32 was read to write this.
import fs from 'node:fs';

const LINE = /^([A-Z][A-Z0-9]*) ([0-9A-F]{8})( only)?((?: \S+)*)$/;

/**
 * A register table read: { registers: { name: { address, set (it has CLR, SET and INV registers), fields: [[name, bit,
 * width]…] } } }, in the table's order. A line that is none, a name or an address twice and a field over another are errors.
 */
export function readRegisters(text) {
  const registers = {}, at = new Set();
  text.split('\n').forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const m = LINE.exec(line);
    if (!m || m[1] in registers || at.has(m[2])) throw new Error(`line ${i + 1}: not a register: ${line}`);
    at.add(m[2]);
    let used = 0;
    const fields = m[4].split(' ').filter(Boolean).map((f) => {
      const [, name, bit, width = '1'] = /^([A-Z][A-Z0-9_]*):(\d+)(?:\+(\d+))?$/.exec(f) ?? [];
      const b = Number(bit), w = Number(width), mask = (2 ** w - 1) * 2 ** b;
      if (!name || !w || b + w > 32 || (used & mask) !== 0) throw new Error(`line ${i + 1}: ${m[1]}: not a field: ${f}`);
      used |= mask;
      return [name, b, w];
    });
    registers[m[1]] = { address: parseInt(m[2], 16), set: !m[3], fields };
  });
  return registers;
}

export const REGISTERS = readRegisters(fs.readFileSync(new URL('./mx360-registers.txt', import.meta.url), 'utf8'));

/** The memories, by the addresses a program is linked for (kseg0's, cached, but the start-up code's, kseg1's), and by the
 *  physical ones its .hex has. The boot flash's last 16 bytes are the configuration words. */
export const MEMORY = {
  boot: { at: 0xbfc00000, size: 0x2ff0 },
  config: { at: 0xbfc02ff0, size: 16 },
  flash: { at: 0x9d000000, size: 512 * 1024 },
  ram: { at: 0x80000000, size: 32 * 1024 },
};
/** A virtual address's physical one (the PIC32MX's fixed mapping of kseg0 and kseg1). */
export const physical = (address) => address % 0x20000000;

/** The interrupts' vectors (table 7-1): the sheet's short name: [vector, its name in a C program]. */
export const VECTORS = {
  CT: [0, 'CORE_TIMER'], CS0: [1, 'CORE_SOFTWARE_0'], CS1: [2, 'CORE_SOFTWARE_1'],
  INT0: [3, 'EXTERNAL_0'], T1: [4, 'TIMER_1'], IC1: [5, 'INPUT_CAPTURE_1'], OC1: [6, 'OUTPUT_COMPARE_1'],
  INT1: [7, 'EXTERNAL_1'], T2: [8, 'TIMER_2'], IC2: [9, 'INPUT_CAPTURE_2'], OC2: [10, 'OUTPUT_COMPARE_2'],
  INT2: [11, 'EXTERNAL_2'], T3: [12, 'TIMER_3'], IC3: [13, 'INPUT_CAPTURE_3'], OC3: [14, 'OUTPUT_COMPARE_3'],
  INT3: [15, 'EXTERNAL_3'], T4: [16, 'TIMER_4'], IC4: [17, 'INPUT_CAPTURE_4'], OC4: [18, 'OUTPUT_COMPARE_4'],
  INT4: [19, 'EXTERNAL_4'], T5: [20, 'TIMER_5'], IC5: [21, 'INPUT_CAPTURE_5'], OC5: [22, 'OUTPUT_COMPARE_5'],
  SPI1: [23, 'SPI_1'], U1: [24, 'UART_1'], I2C1: [25, 'I2C_1'], CN: [26, 'CHANGE_NOTICE'], AD1: [27, 'ADC'],
  PMP: [28, 'PMP'], CMP1: [29, 'COMPARATOR_1'], CMP2: [30, 'COMPARATOR_2'], SPI2: [31, 'SPI_2'], U2: [32, 'UART_2'],
  I2C2: [33, 'I2C_2'], FSCM: [34, 'FAIL_SAFE_MONITOR'], RTCC: [35, 'RTCC'], DMA0: [36, 'DMA_0'], DMA1: [37, 'DMA_1'],
  DMA2: [38, 'DMA_2'], DMA3: [39, 'DMA_3'], FCE: [44, 'FCE'],
};
/** The vector table's slots, 32 bytes each, the last ones no interrupt's of this chip. */
export const SLOTS = 64;
