// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An ELF's sections, its symbols and its DWARF line table (#6618, #6541's phase 4b): what a debugger reads of an Arduino
// sketch's ELF, built by Silinx's avr-gcc with -g (packages/silinx-avr-gcc buildSketch), to set a breakpoint on a C line
// and to say a PC's line (core/program-vars.js programDebug). 32-bit little-endian ELF (avr-gcc's; clang's for an STM32,
// #7068); DWARF 2 to 5's .debug_line, its 32-bit format. Isomorphic module, no DOM, no imports.

const bytesOf = (elf) => (elf instanceof Uint8Array ? elf : new Uint8Array(elf));
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const cstr = (b, o) => { let s = ''; while (o < b.length && b[o]) s += String.fromCharCode(b[o++]); return s; };

/** Its sections: [{ name, type, addr, offset, size, link }], or [] when it is not a 32-bit ELF. */
export function elfSections(elf) {
  const b = bytesOf(elf);
  if (b.length < 52 || b[0] !== 0x7f || b[1] !== 0x45 || b[2] !== 0x4c || b[3] !== 0x46 || b[4] !== 1) return [];
  const v = view(b), shoff = v.getUint32(32, true), shsize = v.getUint16(46, true), shnum = v.getUint16(48, true), shstr = v.getUint16(50, true);
  const raw = Array.from({ length: shnum }, (_, i) => { const o = shoff + i * shsize; return { nameAt: v.getUint32(o, true), type: v.getUint32(o + 4, true), flags: v.getUint32(o + 8, true), addr: v.getUint32(o + 12, true), offset: v.getUint32(o + 16, true), size: v.getUint32(o + 20, true), link: v.getUint32(o + 24, true) }; });
  const names = raw[shstr]?.offset ?? 0;
  return raw.map(({ nameAt, ...s }) => ({ name: cstr(b, names + nameAt), ...s }));
}

/** Its symbols: [{ name, value, size, type (STT_OBJECT 1, STT_FUNC 2), section (its section's index) }]. */
export function elfSymbols(elf) {
  const b = bytesOf(elf), v = view(b), secs = elfSections(b), out = [];
  for (const s of secs.filter(x => x.type === 2)) {   // (SHT_SYMTAB)
    const str = secs[s.link];
    for (let o = s.offset; o + 16 <= s.offset + s.size; o += 16) out.push({ name: cstr(b, str.offset + v.getUint32(o, true)), value: v.getUint32(o + 4, true), size: v.getUint32(o + 8, true), type: b[o + 12] & 15, section: v.getUint16(o + 14, true), local: b[o + 12] >> 4 === 0 });
  }
  return out;
}

/** A section's bytes, or null. */
export function elfSection(elf, name) {
  const b = bytesOf(elf), s = elfSections(b).find(x => x.name === name);
  return s ? b.subarray(s.offset, s.offset + s.size) : null;
}

// a LEB128 at `o`: [value, next offset]
function leb(b, o, signed = false) {
  let v = 0, shift = 0, x;
  do { x = b[o++]; v += (x & 0x7f) * 2 ** shift; shift += 7; } while (x & 0x80);
  if (signed && (x & 0x40)) v -= 2 ** shift;
  return [v, o];
}

// DWARF 5's list of directories or files (#7068) at `o` of the .debug_line `b`: its entries' format (each a content
// type and a form), their count, the entries; [[{ path, dir }], next offset]. A string's form inline, or an offset into
// .debug_line_str or .debug_str (`elf`'s); the others read past.
function entries5(elf, b, v, o) {
  const n = b[o++], format = [];
  for (let k = 0; k < n; k++) { let type, form; [type, o] = leb(b, o); [form, o] = leb(b, o); format.push([type, form]); }
  let count;
  [count, o] = leb(b, o);
  const strs = { 0x1f: elfSection(elf, '.debug_line_str'), 0x0e: elfSection(elf, '.debug_str') }, out = [];
  for (let i = 0; i < count; i++) {
    const e = {};
    for (const [type, form] of format) {
      let x = null;
      if (form === 0x08) { x = cstr(b, o); o += x.length + 1; }                                   // (string)
      else if (form === 0x1f || form === 0x0e) { x = strs[form] ? cstr(strs[form], v.getUint32(o, true)) : null; o += 4; }   // (line_strp, strp)
      else if (form === 0x0f) [x, o] = leb(b, o);                                                // (udata)
      else if (form === 0x0b) x = b[o++];                                                        // (data1)
      else if (form === 0x05) { x = v.getUint16(o, true); o += 2; }                              // (data2)
      else if (form === 0x06) { x = v.getUint32(o, true); o += 4; }                              // (data4)
      else if (form === 0x07) o += 8;                                                            // (data8)
      else if (form === 0x1e) o += 16;                                                           // (data16: an MD5)
      else if (form === 0x09) { let len; [len, o] = leb(b, o); o += len; }                       // (block)
      else throw new Error(`a DWARF 5 line table's form 0x${form.toString(16)}`);
      if (type === 1) e.path = x;          // (DW_LNCT_path)
      else if (type === 2) e.dir = x;      // (DW_LNCT_directory_index)
    }
    out.push(e);
  }
  return [out, o];
}

/** The line table of its .debug_line (`b`, else its section's bytes as they are: XC16's unpadded first, #7069): [{ file
 *  (its name as compiled: its #line's, its directory's when not its compile's), line, addr (a byte's), stmt, end (a
 *  sequence's end) }], in the order of its programs. */
export function dwarfLines(elf, b = elfSection(elf, '.debug_line')) {
  if (!b) return [];
  const v = view(b), rows = [];
  for (let p = 0; p + 4 <= b.length;) {
    const len = v.getUint32(p, true), end = p + 4 + len;
    if (len === 0xffffffff) break;   // (a 64-bit DWARF: not avr-gcc's)
    const version = v.getUint16(p + 4, true), v5 = version >= 5;
    // (DWARF 5's, clang's, #7068: its address's and segment selector's sizes before its header's length)
    const hlen = v.getUint32(p + (v5 ? 8 : 6), true);
    let o = p + (v5 ? 12 : 10);
    const prog = o + hlen;
    const minInst = b[o++];
    if (version >= 4) o++;   // (maximum_operations_per_instruction)
    const defStmt = !!b[o++], lineBase = v.getInt8(o++), lineRange = b[o++], opBase = b[o++];
    const stdLens = [...b.subarray(o, o + opBase - 1)];
    o += opBase - 1;
    let dirs = [''];
    const files = [null];
    const addFile = (at) => { const name = cstr(b, at); let q = at + name.length + 1, dir; [dir, q] = leb(b, q); [, q] = leb(b, q); [, q] = leb(b, q); files.push(dir ? `${dirs[dir]}/${name}` : name); return q; };
    if (v5) {
      // (its directories and files as entries of the formats it gives; its file 0 the compile's own, its directory 0
      // the compile's)
      let list;
      [list, o] = entries5(elf, b, v, o);
      dirs = list.map(e => e.path ?? '');
      [list, o] = entries5(elf, b, v, o);
      files.length = 0;
      for (const e of list) files.push(e.dir ? `${dirs[e.dir]}/${e.path}` : e.path ?? null);
    } else {
      while (b[o]) { const d = cstr(b, o); dirs.push(d); o += d.length + 1; }
      o++;
      while (b[o]) o = addFile(o);
    }
    let addr = 0, file = 1, line = 1, stmt = defStmt;
    const emit = (endSeq = false) => rows.push({ file: files[file] ?? null, line, addr, stmt, end: endSeq });
    for (o = prog; o < end;) {
      const op = b[o++];
      if (op >= opBase) {
        const adj = op - opBase;
        addr += Math.floor(adj / lineRange) * minInst;
        line += lineBase + (adj % lineRange);
        emit();
      } else if (op === 0) {
        let n; [n, o] = leb(b, o);
        const sub = b[o], next = o + n;
        if (sub === 1) { emit(true); addr = 0; file = 1; line = 1; stmt = defStmt; }
        else if (sub === 2) addr = n - 1 === 2 ? v.getUint16(o + 1, true) : v.getUint32(o + 1, true);
        else if (sub === 3) addFile(o + 1);
        o = next;
      } else if (op === 1) emit();
      else if (op === 2) { let n; [n, o] = leb(b, o); addr += n * minInst; }
      else if (op === 3) { let n; [n, o] = leb(b, o, true); line += n; }
      else if (op === 4) [file, o] = leb(b, o);
      else if (op === 5) [, o] = leb(b, o);
      else if (op === 6) stmt = !stmt;
      else if (op === 8) addr += Math.floor((255 - opBase) / lineRange) * minInst;
      else if (op === 9) { addr += v.getUint16(o, true); o += 2; }
      else for (let k = 0; k < stdLens[op - 1]; k++) [, o] = leb(b, o);   // (basic_block, prologue_end, set_isa…)
    }
    p = end;
  }
  return rows;
}

/** A C++ symbol's name as its source says it (_Z3addii: add; a C one's as it is). */
export function demangled(name) {
  const m = /^_Z(\d+)/.exec(name);
  return m ? name.substr(m[0].length, Number(m[1])) : name;
}
