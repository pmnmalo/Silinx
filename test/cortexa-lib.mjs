// Test helper (not a test file): the Cortex-A9 emulator's tests' harness (#4690, test/cortexa-*.test.js). Programs are
// assembled and compiled by @silinx/clang-arm (LLVM's integrated assembler, clang and ld.lld in WebAssembly: an
// assembler and a compiler independent of the emulator) for the ARM state, linked at 0 as a Zynq's PS program is.
import { commands } from '@silinx/clang-arm';
import { Cpu, Bus } from '../packages/silinx-cortexa/src/index.js';
import { readElf32 } from '../core/elf32.js';

export const RAM = 192 * 1024;
const SCRIPT = `ENTRY(_start)
SECTIONS { . = 0; .text : { KEEP(*(.vectors)) *(.text*) *(.rodata*) } .data : { *(.data*) } .bss (NOLOAD) : { *(.bss*) *(COMMON) }
  /DISCARD/ : { *(.ARM.exidx*) } }
`;

/** The ELF of assembly `asm` and C `c` (either); cflags the C's. */
export async function build({ asm = '', c = '', cflags = ['-O2'] }) {
  const files = { 'link.ld': SCRIPT, 'a.s': `.syntax unified\n.arm\n${asm}\n`, 'b.c': c }, objects = [];
  let errors = '';
  const quiet = { stdout: () => {}, stderr: (b) => { if (b) errors += new TextDecoder().decode(b); } };
  const step = async (tool, args, out) => {
    try { files[out] = (await commands[tool](args, files, quiet))[out]; } catch { throw new Error(`${tool} ${out}: ${errors}`); }
  };
  const cc = async (src, extra) => {
    const obj = `${src}.o`;
    await step('clang', ['--target=armv7a-none-eabi', '-mcpu=cortex-a9', '-marm', '-mfloat-abi=soft', ...extra, '-c', src, '-o', obj], obj);
    objects.push(obj);
  };
  if (asm) await cc('a.s', []);
  if (c) await cc('b.c', [...cflags, '-ffreestanding', '-Wall', '-Werror']);
  await step('ld.lld', ['-T', 'link.ld', ...objects, '-L/usr/arm-none-eabi/lib', '--start-group', '-lc', '-lclang_rt.builtins', '--end-group', '-o', 'a.elf'], 'a.elf');
  return files['a.elf'];
}

/** The symbols of an ELF: name -> address (its .symtab read here, apart from the package). */
export function symbols(elf) {
  const v = new DataView(elf.buffer, elf.byteOffset, elf.byteLength), h32 = (o) => v.getUint32(o, true), h16 = (o) => v.getUint16(o, true);
  const at = (i) => { const o = h32(32) + i * h16(46); return { type: h32(o + 4), offset: h32(o + 16), size: h32(o + 20), link: h32(o + 24) }; };
  const map = new Map();
  for (let i = 0; i < h16(48); i++) {
    const s = at(i);
    if (s.type !== 2) continue;
    const names = at(s.link).offset;
    for (let o = s.offset; o < s.offset + s.size; o += 16) {
      let e = names + h32(o), n = '';
      while (elf[e]) n += String.fromCharCode(elf[e++]);
      if (n && !n.startsWith('$')) map.set(n, h32(o + 4));
    }
  }
  return map;
}

/** A core with the ELF loaded in 192 KB at 0, about to run it (a BKPT halts it); cpu.sym(name) a symbol's address;
 *  devices: { name: [base, size, { read, write }] }. */
export function core(elf, { devices = {}, debug = true, ...options } = {}) {
  const e = readElf32(elf);
  if (e.error) throw new Error(e.error);
  const bus = new Bus();
  bus.memory('ocm', 0, RAM);
  for (const [name, [base, size, d]] of Object.entries(devices)) bus.device(name, base, size, d);
  for (const s of e.segments) bus.load(s.addr, s.bytes);
  const cpu = new Cpu({ bus, pc: e.entry, debug, ...options }), map = symbols(elf);
  cpu.sym = (n) => { if (!map.has(n)) throw new Error(`no symbol ${n}`); return map.get(n); };
  return cpu;
}

/** The assembly `asm` run to its BKPT; the core. */
export async function run(asm, { cycles = 1e5, ...options } = {}) {
  const cpu = core(await build({ asm: `.global _start\n_start:\n${asm}` }), options);
  cpu.run(cycles);
  return cpu;
}

/** A small generator of 32-bit words, the same each time, the edges often. */
export function words(seed = 1) {
  const EDGES = [0, 1, 2, 0x7f, 0x80, 0xff, 0x7fff, 0x8000, 0xffff, 0x10000, 0x7fff7fff, 0x80008000, 0x7fffffff, 0x80000000, 0x80000001, 0xffff0000, 0xfffffffe, 0xffffffff];
  let s = seed >>> 0;
  const next = () => { s = (s + 0x9e3779b9) >>> 0; let t = s ^ (s >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); return (t ^ (t >>> 15)) >>> 0; };
  return () => { const k = next(); return k % 3 === 0 ? EDGES[next() % EDGES.length] : next(); };
}
