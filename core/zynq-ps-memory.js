// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The memory a Zynq's PS program is linked, loaded and run in (#4687, #4692): the on-chip memory's low 192 KB, there after
// a reset, unless its device asks for the DDR (its `psMem`, core/zynq-ps.js; nodePs gives it as its PS's `mem`), on a board
// that describes one (core/boards-vivado.js `ps.ddr`). The DDR is there only once it is set up (core/zynq-ps-ddr.js), which
// the loader does before the program. Isomorphic module (browser + Node).
import { DDR_START, ddrInit } from './zynq-ps-ddr.js';

/** The OCM's low part: [start, end). */
export const OCM = { start: 0x00000000, end: 0x00030000 };
/** The on-chip memory as a program's: its id (`psMem`'s value: none), its bounds, its region in the linker script, its name. */
export const OCM_MEMORY = Object.freeze({ id: '', ...OCM, region: 'OCM', name: 'the on-chip memory' });

const sizeOf = (bytes) => (bytes >= 2 ** 20 ? `${bytes / 2 ** 20} MB` : `${bytes / 1024} KB`);
/** A memory's size, as the messages say it. */
export const memorySize = (m) => sizeOf(m.end - m.start);

/** The memory of the program of PS `ps` (nodePs(n)): OCM_MEMORY, or its board's DDR from DDR_START on ({ …, busBits }); one
 *  that cannot be set up, { error }. */
export function psMemory(ps) {
  if (ps?.mem !== 'ddr') return OCM_MEMORY;
  const r = ddrInit(ps);
  return r.error ? { error: r.error } : { id: 'ddr', start: r.start, end: r.bytes, region: 'DDR', name: 'the DDR', busBits: ps.ddr.busBits };
}

/** A memory's bytes kept as they are written, a piece of 64 KB made at its first write, the rest read as 0: a DDR's, of which
 *  a program uses little. read(address, size), write(address, size, value), little-endian. */
export class SparseMemory {
  constructor() { this.pieces = new Map(); }
  byte(a) { return this.pieces.get(Math.floor(a / 0x10000))?.[a % 0x10000] ?? 0; }
  read(a, size) { let v = 0; for (let i = size - 1; i >= 0; i--) v = v * 256 + this.byte(a + i); return v; }
  write(a, size, value) {
    for (let i = 0, v = value; i < size; i++, v = Math.floor(v / 256)) {
      const k = Math.floor((a + i) / 0x10000);
      if (!this.pieces.has(k)) this.pieces.set(k, new Uint8Array(0x10000));
      this.pieces.get(k)[(a + i) % 0x10000] = v % 256;
    }
  }
}

export { DDR_START };
