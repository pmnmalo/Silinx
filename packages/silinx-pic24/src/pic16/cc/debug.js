// silinx-pic24/pic16-cc - what a debugger asks of a program (#10325): the instructions where each of its lines begins, its
// functions, and where its variables are, by their names in C.

import { inProgram, named } from './objects.js';

const described = (o) => ({ name: o.sym.name, addr: o.addr, size: o.size, type: o.sym.type.name, signed: o.sym.type.signed });

/**
 * list: the program's instructions (asm.js); functions: [{ name, fn, addr, end }]; globals: the program's objects; lowered:
 * each function's code. { lines: [{ file, line, addr }] (each instruction where the line changes), routines: [{ name, addr,
 * size }], data: [{ name, addr, size, type, signed }] (in the data memory; a function's static one with the function's name
 * before it, f.n), locals: [{ name, fn, … }] (a function's own: their bytes are another's when it is not active) }.
 */
export function debugOf(list, functions, globals, lowered) {
  const lines = [];
  let last = null;
  for (const i of [...list].sort((a, b) => a.addr - b.addr)) {
    const key = i.at && `${i.fn}:${i.at.file}:${i.at.line}`;
    if (key && key !== last) lines.push({ file: i.at.file, line: i.at.line, addr: i.addr });
    last = key;
  }
  const routines = functions.map((f) => ({ name: f.name, addr: f.addr, size: f.end - f.addr })).sort((a, b) => a.addr - b.addr);
  const data = globals.map((o) => ({ ...described(o), name: o.sym.within ? `${o.sym.within.name}.${o.sym.name}` : o.sym.name })).sort((a, b) => a.addr - b.addr);
  const locals = [];
  for (const { name, fn } of functions) {
    const own = new Set([...lowered.values()].flatMap((x) => x.code.flatMap(named)).filter((o) => o.fn === fn && o.sym && !inProgram(o)));
    for (const o of own) locals.push({ ...described(o), fn: name });
  }
  return { lines, routines, data, locals };
}
