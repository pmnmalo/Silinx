// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The instructions of a Zynq PS's compiled program as its debugger shows them (#4690; docs/SPECIFICATION.md): those
// around the one it stopped before, each its address, its bytes as they are in the memory now, its text
// (packages/silinx-cortexa's disassembler) and its source's line. Which bytes are A32, Thumb or data is what the ELF says
// (its mapping symbols $a, $t, $d: AAELF32 5.5.5), so a constant between two functions is never shown as an instruction. One with no
// text (a floating-point one…) is `.inst` and its word, a constant `.word`. Isomorphic module, no DOM.
//
//   const code = new PsCode(elf, { byte: (a) => bus.read(a, 1), start: OCM.start, end: OCM.end });
//   code.rows(cpu.pc, { thumb, it, lines, breaks, addresses }); code.starts(0x5c);
import { disassemble, itAfter } from '../packages/silinx-cortexa/src/index.js';
import { elfSections, elfSymbols } from './elf-dwarf.js';

const SHF_EXEC = 4;
const hex = (v, n = 0) => v.toString(16).padStart(n, '0');

export class PsCode {
  /** `elf` its bytes; byte(a): a byte of its memory, whose code is from `start` to `end`. */
  constructor(elf, { byte, start, end }) {
    Object.assign(this, { byte, start, end });
    this.regions = regionsOf(elf);
    this.labels = labelsOf(elf).filter((l) => this.regionAt(l.addr));
  }

  regionAt(a) { return this.regions.find((r) => a >= r.start && a < r.end) ?? null; }

  // the instruction at `a`: { w, size }
  read(a, thumb) {
    const half = (x) => this.byte(x) | (this.byte(x + 1) << 8);
    if (!thumb) return { w: (half(a) | (half(a + 2) << 16)) >>> 0, size: 4 };
    const w = half(a);
    return w >= 0xe800 ? { w: ((w << 16) | half(a + 2)) >>> 0, size: 4 } : { w, size: 2 };
  }

  /** Whether an instruction of the program starts at the address `a`. */
  starts(a) {
    const r = Number.isInteger(a) ? this.regionAt(a) : null;
    if (!r || r.kind === 'd') return false;
    if (r.kind === 'a') return (a - r.start) % 4 === 0;
    let x = r.start;
    while (x < a) x += this.read(x, true).size;
    return x === a;
  }

  // an address by the label at or before it: <bump+0x4>
  place(a) { const r = this.regionAt(a) && this.labels.findLast((l) => l.addr <= a); return r ? ` <${r.name}${a > r.addr ? `+0x${hex(a - r.addr)}` : ''}>` : ''; }

  // where an instruction goes to or reads its constant, after its text: a branch's address by its label, a load's too
  target({ text, to }) { return to === null ? '' : text.endsWith(`0x${hex(to)}`) ? this.place(to) : ` @ 0x${hex(to)}${this.place(to)}`; }

  /** The instructions around `pc`, up to `before` before it and `after` after it: [{ addr, word (in hexadecimal), text,
   *  label (at its first one: a routine's name), file, line (at a line's first one), pc (the one about to run), stop ('line',
   *  'address': a breakpoint there, or null) }]. thumb, it: the processor's state there; lines: a Map of addresses to
   *  { file, line }; breaks, addresses: the breakpoints' addresses, by line and by address. */
  rows(pc, { thumb = false, it = 0, lines = new Map(), breaks = new Map(), addresses = new Set(), before = 16, after = 24 } = {}) {
    const to = pc + 4 * (after + 1);
    let list = this.regionAt(pc)?.kind === (thumb ? 't' : 'a') ? this.walk(this.startBefore(pc, 4 * before), to, pc, { it }) : [];
    // (where the ELF says no instruction starts, a branch into the middle of one: from there on, in the state it is in)
    if (!list.some((x) => x.addr === pc)) list = this.walk(pc, to, pc, { it, as: thumb ? 't' : 'a' });
    const k = list.findIndex((x) => x.addr === pc);
    return list.slice(Math.max(0, k - before), k + after + 1).map((x) => ({
      ...x, label: this.labels.find((y) => y.addr === x.addr)?.name ?? null, file: lines.get(x.addr)?.file ?? null, line: lines.get(x.addr)?.line ?? null,
      pc: x.addr === pc, stop: breaks.has(x.addr) ? 'line' : addresses.has(x.addr) ? 'address' : null,
    }));
  }

  // where to read from to have the `n` bytes before `pc`: a label or a part's start, where an instruction starts, with no
  // gap from there to it
  startBefore(pc, n) {
    let k = this.regions.indexOf(this.regionAt(pc));
    while (k > 0 && this.regions[k - 1].end === this.regions[k].start) k--;
    const first = this.regions[k].start, from = [...this.regions.map((r) => r.start), ...this.labels.map((l) => l.addr)].filter((a) => a >= first && a <= pc - n);
    return Math.max(first, ...from);
  }

  // the instructions and the constants from `a` to `end`; `as`: all of that kind, whatever the ELF says
  walk(a, end, pc, { it, as = null }) {
    const out = [];
    let block = 0;   // (ITSTATE: the processor's own at its PC)
    while (a < end && a >= this.start && a < this.end) {
      const region = as ? { kind: as, end: this.end } : this.regionAt(a);
      if (!region) break;
      if (region.kind === 'd') {
        const n = Math.min(4 - (a % 4), region.end - a), bytes = Array.from({ length: n }, (_, k) => hex(this.byte(a + k), 2)).reverse().join('');
        out.push({ addr: a, word: bytes, text: n === 4 ? `.word 0x${bytes}` : `.byte ${bytes.match(/../g).reverse().map((b) => `0x${b}`).join(', ')}` });
        a += n; block = 0;
        continue;
      }
      const thumb = region.kind === 't';
      if (a + (thumb ? 2 : 4) > this.end) break;
      const { w, size } = this.read(a, thumb);
      if (a === pc) block = it;
      const d = disassemble(w, { pc: a, thumb, it: block });
      out.push({ addr: a, word: hex(w, size * 2), text: d ? `${d.text}${this.target(d)}` : `.inst 0x${hex(w, size * 2)}` });
      block = thumb ? itAfter(w, block) : 0;
      a += size;
    }
    return out;
  }
}

// the code's parts by the ELF's mapping symbols: [{ start, end, kind: 'a' (A32), 't' (Thumb), 'd' (data) }]
function regionsOf(elf) {
  const secs = elfSections(elf), at = new Map();
  for (const s of elfSymbols(elf)) if (/^\$[atd](\.|$)/.test(s.name) && secs[s.section]?.flags & SHF_EXEC) at.set(s.value, { start: s.value, kind: s.name[1], end: secs[s.section].addr + secs[s.section].size });
  const list = [...at.values()].sort((a, b) => a.start - b.start);
  list.forEach((r, k) => { r.end = Math.min(r.end, list[k + 1]?.start ?? Infinity); });
  return list.filter((r) => r.end > r.start);
}

// the code's labels: [{ name, addr }], a function's name before another's at its address (a Thumb one's bit 0 off)
function labelsOf(elf) {
  const secs = elfSections(elf), at = new Map();
  for (const s of elfSymbols(elf)) {
    if (!s.name || /^[$.]/.test(s.name) || (s.type !== 0 && s.type !== 2) || !(secs[s.section]?.flags & SHF_EXEC)) continue;
    if (s.type === 0 && s.name.startsWith('__')) continue;   // (the linker's own: __dso_handle, at 0)
    const addr = s.type === 2 ? s.value & ~1 : s.value;
    if (s.type === 2 || !at.has(addr)) at.set(addr, { name: s.name, addr });
  }
  return [...at.values()].sort((a, b) => a.addr - b.addr);
}

/** An instruction as the console says it: 0x5c: e5901000  ldr r1, [r0]. */
export const codeText = (r) => `0x${hex(r.addr)}: ${r.word}  ${r.text}`;
