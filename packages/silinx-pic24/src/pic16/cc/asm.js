// silinx-pic24/pic16-cc - the program put together (#10325): its instructions' banks chosen, each function in one page of 2K
// words, the jumps and the calls given their addresses, the 35 instructions' words (DS39582C table 15-2) and the listing.
//
// Banks: the banks that may be selected are followed through each function and from one to the next, and RP0 and RP1 are set
// only where one of them does not reach the byte. Pages: inside a function PCLATH holds its page; a call to another sets
// it and sets it back.

import { ERASED, REG } from '../device.js';
import { CompileError } from './report.js';

const PAGE = 0x800, STATUS = REG.STATUS, PCLATH = REG.PCLATH;
const BYTE = { MOVWF: 0x0080, CLRF: 0x0180, SUBWF: 0x0200, DECF: 0x0300, IORWF: 0x0400, ANDWF: 0x0500, XORWF: 0x0600, ADDWF: 0x0700, MOVF: 0x0800,
  COMF: 0x0900, INCF: 0x0a00, DECFSZ: 0x0b00, RRF: 0x0c00, RLF: 0x0d00, SWAPF: 0x0e00 };
const BITS = { BCF: 0x1000, BSF: 0x1400, BTFSC: 0x1800, BTFSS: 0x1c00 };
const LITERAL = { MOVLW: 0x3000, IORLW: 0x3800, ANDLW: 0x3900, XORLW: 0x3a00, SUBLW: 0x3c00, ADDLW: 0x3e00 };
const ALONE = { NOP: 0x0000, RETURN: 0x0008, RETFIE: 0x0009, SLEEP: 0x0063, CLRWDT: 0x0064 };
const SKIPS = ['BTFSC', 'BTFSS', 'DECFSZ'];

const h = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
const status = (op, b) => ({ op, f: { sfr: STATUS }, b });
const pclath = (op, b) => ({ op, f: { sfr: PCLATH }, b });

/** functions: [{ name, fn, code (gen.js) }], main first; start: the instructions before main. { words, listing, size (the words
 *  used), code ([{ addr, word, text, at }]) }. */
export function assemble(device, functions, start) {
  const first = { name: 'start', fn: null, code: [...start, { op: 'GOTO', main: true }] };
  const all = [first, ...functions];
  banks(device, all);
  const placed = pages(device, all), at = new Map(all.map((f) => [f.fn, f.addr]));
  const code = [{ addr: 0, op: 'GOTO', to: first.addr }, { addr: 4, op: 'RETFIE' }];
  for (const f of placed) code.push(...resolve(f, at));
  const words = new Array(Math.max(...code.map((i) => i.addr)) + 1).fill(ERASED), names = nameOf(device);
  const out = code.map((i) => { const word = encode(i); words[i.addr] = word; return { addr: i.addr, word, text: textOf(i, names), at: i.at ?? null, fn: i.fn }; });
  return { words, size: code.length, code: out, listing: listing(out) };
}

// ---- the banks: `sees` the banks from which an instruction's byte is reached
const address = (f) => (f.sfr !== undefined ? f.sfr : f.obj.addr + f.off);
function sees(device, addr) {
  const home = device.map[addr], set = [];
  for (let b = 0; b < 4; b++) if (device.map[(addr & 0x7f) | (b << 7)] === home) set.push(b);
  if (home < 0 || !set.length) throw new Error(`pic16-cc: nothing at the address ${h(addr, 3)}h`);
  return set;
}
const ANY = 15, bitsOf = (set) => set.reduce((m, b) => m | (1 << b), 0);

function banks(device, all) {
  const cache = new Map(), reach = (addr) => { if (!cache.has(addr)) cache.set(addr, bitsOf(sees(device, addr))); return cache.get(addr); };
  // what may be selected at each label, at each function's start and end: it only grows, until nothing changes
  const entry = new Map(all.map((f) => [f.fn, 0])), exit = new Map(all.map((f) => [f.fn, 0]));
  entry.set(null, 1);   // (a reset selects bank 0)
  const labels = new Map(all.map((f) => [f, new Map()]));
  let changed = true;
  const grow = (map, key, set) => { const old = map.get(key) ?? 0; if ((old | set) !== old) { map.set(key, old | set); changed = true; } };
  const walk = (f, write) => {
    const at = labels.get(f), out = [];
    let now = entry.get(f.fn), skipped = false;   // (0: not reached yet)
    for (const ins of f.code) {
      if (ins.label !== undefined) { if (now) grow(at, ins.label, now); now = at.get(ins.label) ?? 0; out.push(ins); continue; }
      if (ins.f && now) {
        const may = reach(address(ins.f));
        if (now & ~may) {
          if (skipped) throw new Error('pic16-cc: a bank to select after a skip');
          now = select(now, may, out, ins.at);
        }
      }
      if (now && ins.op === 'GOTO') {
        if (ins.main) grow(entry, all[1].fn, now);
        else if (!ins.next) { grow(at, ins.l, now); if (!skipped) now = 0; }
      }
      if (now && ins.call) { grow(entry, ins.call, now); now = exit.get(ins.call); }
      if (now && ins.op === 'RETURN') { grow(exit, f.fn, now); if (!skipped) now = 0; }
      out.push(ins);
      skipped = SKIPS.includes(ins.op);
    }
    if (write) f.code = out;
  };
  while (changed) { changed = false; for (const f of all) walk(f, false); }
  for (const f of all) walk(f, true);
}
// from one of the banks `now` to one of `may`, by as few BCF and BSF as there can be: the bank
function select(now, may, out, at) {
  const list = (m) => [0, 1, 2, 3].filter((b) => m & (1 << b));
  const changes = (to) => [0, 1].filter((r) => list(now).some((b) => ((b ^ to) >> r) & 1));
  const to = list(may & ANY).sort((x, y) => changes(x).length - changes(y).length || x - y)[0];
  for (const r of changes(to)) out.push({ ...status((to >> r) & 1 ? 'BSF' : 'BCF', 5 + r), at });
  return 1 << to;
}

// ---- the pages: each function whole in one, the first where it fits; its calls to another page take more words
const length = (f, page, pageOf) => f.code.reduce((n, i) => n + (i.label !== undefined ? 0 : i.call ? 1 + 2 * turns(page, pageOf(i.call)).length : i.main ? 1 + turns(page, pageOf(f.main)).length : 1), 0);
const turns = (from, to) => [0, 1].filter((r) => ((from ^ to) >> r) & 1);

function pages(device, all) {
  const count = device.flashWords / PAGE || 1, room = Array.from({ length: Math.ceil(count) }, (_, p) => Math.min(PAGE, device.flashWords) - (p ? 0 : 5)), lists = room.map(() => []);
  const far = count > 1 ? (from) => 3 - from : () => 0;   // (the most words a call may take)
  all[0].main = all[1].fn;
  for (const f of all) {
    const p = room.findIndex((free, page) => length(f, page, () => far(page)) <= free);
    if (p < 0) throw new CompileError(f.fn?.at ?? null, `the program memory is full: ${f.name} has no room in the ${device.name}'s ${device.flashWords} words${count > 1 ? ', a function whole in a page of 2048' : ''}`);
    f.page = p;
    room[p] -= length(f, p, () => far(p));
    lists[p].push(f);
  }
  const pageOf = new Map(all.map((f) => [f.fn, f.page]));
  lists.forEach((list, p) => {
    let addr = p * PAGE + (p ? 0 : 5);
    for (const f of list) { f.addr = addr; addr += length(f, p, (g) => pageOf.get(g)); }
  });
  for (const f of all) f.pageOf = pageOf;
  return lists.flat();
}

// a function's instructions with their addresses: its labels', its calls'
function resolve(f, at) {
  const list = [], labels = new Map();
  let addr = f.addr;
  const put = (i) => { list.push({ ...i, addr: addr++, fn: f.name }); };
  const turn = (to, back, src) => { for (const r of turns(f.page, to)) put({ ...pclath((((back ? f.page : to) >> r) & 1) ? 'BSF' : 'BCF', 3 + r), at: src }); };
  for (const i of f.code) {
    if (i.label !== undefined) labels.set(i.label, addr);
    else if (i.call) { const p = f.pageOf.get(i.call); turn(p, false, i.at); put({ ...i, to: at.get(i.call) }); turn(p, true, i.at); }
    else if (i.main) { turn(f.pageOf.get(f.main), false); put({ ...i, to: at.get(f.main) }); }
    else put(i.next ? { ...i, to: addr + 1 } : i);
  }
  for (const i of list) if (i.l !== undefined) { i.to = labels.get(i.l); if (i.to === undefined) throw new Error(`pic16-cc: no label ${i.l} in ${f.name}`); }
  return list;
}

// ---- the words
function encode(i) {
  const { op } = i;
  if (Object.hasOwn(ALONE, op)) return ALONE[op];
  if (op === 'GOTO' || op === 'CALL') return (op === 'CALL' ? 0x2000 : 0x2800) | (i.to & 0x7ff);
  if (Object.hasOwn(LITERAL, op)) {
    if (!(i.k >= 0 && i.k <= 0xff)) throw new Error(`pic16-cc: ${op} ${i.k}`);
    return LITERAL[op] | i.k;
  }
  const f = address(i.f) & 0x7f;
  if (Object.hasOwn(BITS, op)) return BITS[op] | (i.b << 7) | f;
  if (!Object.hasOwn(BYTE, op)) throw new Error(`pic16-cc: no instruction ${op}`);
  return BYTE[op] | (i.d === 'F' ? 0x80 : 0) | f;
}

const nameOf = (device) => new Map(Object.entries(device.names).map(([n, a]) => [a, n]));
function textOf(i, names) {
  const f = i.f && (i.f.obj ? `${i.f.obj.name.replace(/\W/g, '_')}${i.f.obj.size > 1 ? `+${i.f.off}` : ''}` : names.get(i.f.sfr) ?? `${h(i.f.sfr, 2)}h`);
  const args = [f, i.b, i.d, i.k !== undefined ? `0x${h(i.k, 2)}` : undefined, i.to !== undefined ? `0x${h(i.to, 4)}` : undefined].filter((x) => x !== undefined);
  return `${i.op}${args.length ? ` ${args.join(', ')}` : ''}`;
}
function listing(code) {
  let fn = null, line = null;
  return [...code].sort((a, b) => a.addr - b.addr).flatMap((i) => {
    const out = [], src = i.at?.file ? `${i.at.file}:${i.at.line}` : null;
    if (i.fn && i.fn !== fn) { fn = i.fn; out.push(`${fn}:`); }
    out.push(`  ${h(i.addr, 4)}  ${h(i.word, 4)}  ${src && src !== line ? `${i.text.padEnd(32)}; ${src}` : i.text}`);
    line = src ?? line;
    return out;
  }).join('\n');
}
