// silinx-pic24/pic16-cc - what a program keeps in the chip's memories (#10325): an object { name, size, fn (the function whose
// it is, or null: the program's), sym, addr (given in memory.js or, in the program memory, in asm.js) }; which of them an
// operation of the three-address code (lower.js) names; and the bytes an object starts with.
//
// An address is two bytes. In the data memory its bit 8 is IRP's; in the program memory its bit 15 is 1, so that a pointer
// to a const says by itself which of the two it goes to.

import { VOID } from './types.js';

/** A variable's object: the program's (global) or its function's. */
export const objectOf = (sym, fn) => (sym.obj ??= { name: sym.name, size: sym.type.size, fn: sym.global ? null : fn, sym });
/** A function's result, where it leaves it. */
export const resultOf = (f) => (f.type === VOID ? null : (f.result ??= { name: `${f.name}'s result`, size: f.type.size, fn: f }));
export const inProgram = (obj) => Boolean(obj.sym?.rom);

/** The objects an operation names, by their bytes or by their address. */
export const named = (op) => ['d', 'a', 'b', 'p', 'index', 'base'].flatMap((k) => { const x = op[k]; return x?.obj ? [x.obj] : x?.addr ? [x.addr] : []; });

/** Every object of the program's code, and those whose addresses are the first values of one of them. */
export function reached(codes) {
  const list = [], seen = new Set();
  const see = (obj, at) => {
    if (seen.has(obj)) return;
    seen.add(obj);
    list.push({ obj, at });
    for (const x of obj.sym?.init ?? []) if (x.sym) see(objectOf(x.sym), at);
  };
  for (const code of codes) for (const op of code) for (const obj of named(op)) see(obj, op.at);
  return list;
}

/** The bytes an object starts with: numbers, or a byte of an address { ref, off, part: 0 or 1 }. */
export function firstBytes(obj) {
  const bytes = new Array(obj.size).fill(0);
  for (const x of obj.sym.init) {
    if (x.width) { const m = (2 ** x.width - 1) << x.pos; bytes[x.off] = (bytes[x.off] & ~m) | ((x.v << x.pos) & m); continue; }
    for (let i = 0; i < x.size && x.off + i < obj.size; i++) {
      bytes[x.off + i] = !x.sym ? Number(BigInt.asUintN(32, BigInt(x.v)) >> BigInt(8 * i)) & 0xff : i < 2 ? { ref: objectOf(x.sym), off: x.delta, part: i } : 0;
    }
  }
  return bytes;
}
/** A byte of an address, a number, when every object has its place. */
export function addressByte({ ref, off, part }) {
  const a = ref.addr + off;
  return part ? ((a >> 8) & 0xff) | (inProgram(ref) ? 0x80 : 0) : a & 0xff;
}
