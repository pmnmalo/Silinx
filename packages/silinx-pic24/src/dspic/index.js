// silinx-pic24/dspic - the dsPIC33's core (#5506): the PIC24's with the DSP engine, the DO loop, and modulo and
// bit-reversed addressing, and its assembler. An entry of its own: silinx-pic24's loads none of it.

export { DspCPU, DSP_SFR } from './cpu.js';
export { dspAssemble, dspExtension } from './asm.js';
export { MU810 } from './mu810-map.js';
export { createMu810, parseMu810Hex } from './mu810.js';
