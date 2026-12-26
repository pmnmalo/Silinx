// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What differs between the chips XC16 builds for (#11044: the PIC24FJ1024GB610 and the dsPIC33EP512MU810): how its .hex and its
// configuration words are read, its data memory, its emulator and its board's (packages/silinx-pic24, the dsPIC33's its `dspic`
// entry). Each chip's modules are loaded on their first use. Isomorphic module.
import { XC16_DEVICES } from './xc16-compile.js';

// (ram: the data memory's first and last byte, core/pic24-c-debug.js's variables and Try it's globals)
const CHIPS = {
  async PIC24F() {
    const [{ parseHex }, { readConfig }, { FLASH_END }] = await Promise.all([import('../packages/silinx-pic24/src/hex.js'),
      import('../packages/silinx-pic24/src/config.js'), import('../packages/silinx-pic24/src/device.js')]);
    return { parse: (hex) => parseHex(hex), config: readConfig, flashEnd: FLASH_END, ram: [0x0800, 0x87ff],
      emulator: async () => { const m = await import('../packages/silinx-pic24/src/index.js'); return { Node: m.Pic24Node, Board: m.Explorer1632 }; } };
  },
  async dsPIC33E() {
    const [{ parseHex }, { readMu810Config }, { MU810 }] = await Promise.all([import('../packages/silinx-pic24/src/hex.js'),
      import('../packages/silinx-pic24/src/dspic/config.js'), import('../packages/silinx-pic24/src/dspic/mu810-map.js')]);
    return { parse: (hex) => parseHex(hex, MU810.flashEnd), config: readMu810Config, flashEnd: MU810.flashEnd, ram: [MU810.ramStart, MU810.dataBytes - 1],
      emulator: async () => { const m = await import('../packages/silinx-pic24/src/dspic/index.js'); return { Node: m.DspicNode, Board: m.DspicExplorer1632 }; } };
  },
};

/**
 * The chip of the board `board` (XC16_DEVICES'): { parse(hex) (parseHex's result, its flash's), config(parsed) (its configuration
 * words read: { jtag, … }), ram: [first, last] (its data memory's bytes), emulator() (its { Node, Board }) }.
 */
export async function xc16Chip(board) {
  const c = await CHIPS[XC16_DEVICES[board].family]();
  return { parse: c.parse, ram: c.ram, emulator: c.emulator,
    config: (p) => c.config((a) => (a <= c.flashEnd ? p.program[a >> 1] : p.config.get(a) ?? 0xffffff)) };
}
