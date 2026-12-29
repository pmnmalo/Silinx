// @silinx/mips-gcc's driver (#11103, packages/silinx-mips-gcc/src/flags.js, elf.js): the commands GCC 16.2.0's own driver runs
// for the PIC32MX's flags (its -###, but Silinx's folders), the link by Silinx's linker script, an object's interrupt handlers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileSteps, linkSteps, linkArgs, preprocessSteps, DEVICES } from '../packages/silinx-mips-gcc/src/flags.js';
import { symbols, handlers, bytesIn } from '../packages/silinx-mips-gcc/src/elf.js';
import { createMipsGcc } from '../packages/silinx-mips-gcc/src/index.js';

const INC = ['-nostdinc', '-isystem', '/sysroot/pic32/include', '-isystem', '/sysroot/picolibc/include', '-isystem', '/sysroot/gcc/include'];
const TARGET = ['-G', '0', '-mel', '-march=mips32r2', '-mabi=32', '-msoft-float', '-mno-abicalls', '-mllsc', '-mips32r2', '-mno-shared'];
const CODE = ['-fno-pic', '-fstrict-volatile-bitfields', '-fno-asynchronous-unwind-tables', '-ffunction-sections', '-fdata-sections'];
const AS = ['-mabi=32', '-march=mips32r2', '-mno-shared', '-msoft-float'];

test('#11103 a C source: cc1 to its assembly, then as; -g and the level; extra flags before the source', () => {
  assert.deepEqual(compileSteps('main.c', 'main.c.o'), [
    { tool: 'cc1', args: ['-quiet', ...INC, 'main.c', '-quiet', '-dumpbase', 'main.c', '-dumpbase-ext', '.c', ...TARGET, '-g', '-Os', ...CODE, '-o', 'main.c.s'] },
    { tool: 'as', args: ['-G', '0', '-EL', '-mips32r2', '-O2', '-g', ...AS, '-o', 'main.c.o', 'main.c.s'] },
  ]);
  const [cc1, as] = compileSteps('src/a.c', 'src_a.c.o', { debug: false, optimize: '-O0', extra: ['-Wall', '-DN=3'] });
  assert.deepEqual(cc1.args, ['-quiet', ...INC, '-Wall', '-DN=3', 'src/a.c', '-quiet', '-dumpbase', 'a.c', '-dumpbase-ext', '.c', ...TARGET, '-O0', ...CODE, '-o', 'src_a.c.s']);
  assert.equal(as.args[4], '-O1', 'as at -O1 for a program at -O0');
});

test('#11103 an assembly source: a .S preprocessed then assembled, a .s assembled, their lines for a debugger with -g', () => {
  const s = compileSteps('swap.S', 'swap.S.o', { extra: ['-DN=3'] });
  assert.deepEqual(s.map((x) => x.tool), ['cc1', 'as']);
  assert.deepEqual(s[0].args, ['-E', '-lang-asm', '-quiet', ...INC, '-DN=3', 'swap.S', ...TARGET, '-g', '-fworking-directory', '-Os', '-fno-directives-only', '-o', 'swap.S.s']);
  assert.deepEqual(s[1].args.slice(0, 3), ['--gdwarf-5', '-G', '0']);
  assert.deepEqual(compileSteps('raw.s', 'raw.s.o', { debug: false }), [{ tool: 'as', args: ['-G', '0', '-EL', '-mips32r2', '-O2', ...AS, '-o', 'raw.s.o', 'raw.s'] }]);
});

test('#11103 the preprocessing for #pragma config: no warning of its own (the compile says them)', () => {
  assert.deepEqual(preprocessSteps('main.c', 'x.i', { extra: ['-DN=3'] }), [{ tool: 'cc1', args: ['-E', '-quiet', ...INC, '-DN=3', '-w', 'main.c', ...TARGET, '-o', 'x.i'] }]);
});

test('#11103 the link: the chip\'s linker script, start-up code, the words, the libraries; the .hex; an unknown device', () => {
  const [ld, hex] = linkSteps(['a.o', 'b.o'], { config: ['--defsym=__DEVCFG1=0xff7fdedb'] });
  assert.deepEqual(ld, { tool: 'ld', args: ['-EL', '-o', 'program.elf', '--defsym=__DEVCFG1=0xff7fdedb', '-T', '/sysroot/pic32/pic32mx360f512l.ld', '--gc-sections',
    '/sysroot/pic32/crt0.o', 'a.o', 'b.o', '-L/sysroot/picolibc/lib', '-L/sysroot/gcc/lib', '--start-group', '-lc', '-lm', '-lgcc', '--end-group'] });
  assert.deepEqual(hex, { tool: 'objcopy', args: ['-O', 'ihex', 'program.elf', 'program.hex'] });
  assert.equal(linkArgs([], { root: '/x' })[1], '/x/pic32/pic32mx360f512l.ld');
  assert.deepEqual(DEVICES, { pic32mx360f512l: { flash: 512 * 1024, flashAt: 0x1d000000, ram: 32 * 1024 } });
  assert.throws(() => linkSteps(['a.o'], { device: 'pic32mz' }), /no device 'pic32mz' \(pic32mx360f512l\)/);
});

// an object made here: its sections by name (none, the ones given, the symbols', their names', the sections' names')
function object(sections, syms) {
  const names = ['', ...sections, '.symtab', '.strtab', '.shstrtab'], table = (list) => { let t = '\0'; const at = list.map((n) => { if (!n) return 0; const o = t.length; t += `${n}\0`; return o; }); return [Buffer.from(t, 'latin1'), at]; };
  const [shstr, nameAt] = table(names), [str, symAt] = table(syms.map((s) => s.name));
  const symtab = Buffer.alloc(16 * (syms.length + 1));
  syms.forEach((s, i) => { const o = 16 * (i + 1); symtab.writeUInt32LE(symAt[i], o); symtab.writeUInt32LE(s.value, o + 4); symtab.writeUInt32LE(s.size, o + 8); symtab[o + 12] = 0x10 | s.type; symtab.writeUInt16LE(s.abs ? 0xfff1 : names.indexOf(s.section), o + 14); });
  const head = Buffer.alloc(52), body = [symtab, str, shstr], sh = Buffer.alloc(40 * names.length);
  let at = 52;
  body.forEach((b, k) => { const i = names.length - 3 + k; sh.writeUInt32LE(k ? 3 : 2, 40 * i + 4); sh.writeUInt32LE(at, 40 * i + 16); sh.writeUInt32LE(b.length, 40 * i + 20); if (!k) sh.writeUInt32LE(i + 1, 40 * i + 24); at += b.length; });
  names.forEach((_, i) => sh.writeUInt32LE(nameAt[i], 40 * i));
  head.write('\x7fELF', 'latin1'); head.writeUInt32LE(at, 32); head.writeUInt16LE(names.length, 48); head.writeUInt16LE(names.length - 1, 50);
  return new Uint8Array(Buffer.concat([head, ...body, sh]));
}

test('#11103 an object\'s symbols and its interrupt handlers: the functions of the sections __ISR puts them in', () => {
  const o = object(['.text.main', '.isr.4', '.isr.8'], [{ name: 'main', section: '.text.main', type: 2, value: 0, size: 20 }, { name: 't1', section: '.isr.4', type: 2, value: 0, size: 8 },
    { name: '$L2', section: '.isr.4', type: 0, value: 4, size: 0 }, { name: 'again', section: '.isr.4', type: 2, value: 8, size: 8 }, { name: 'rtc', section: '.isr.8', type: 2, value: 0, size: 8 },
    { name: 'main.c', abs: true, type: 4, value: 0, size: 0 }]);
  assert.deepEqual(symbols(o).slice(1, 3), [{ name: 'main', value: 0, size: 20, type: 2, section: '.text.main' }, { name: 't1', value: 0, size: 8, type: 2, section: '.isr.4' }]);
  assert.equal(symbols(o).at(-1).section, '', 'an absolute symbol is in no section');
  assert.deepEqual(handlers(o), [{ vector: 4, name: 't1' }, { vector: 4, name: 'again' }, { vector: 8, name: 'rtc' }]);
  assert.deepEqual(handlers(object(['.text'], [])), []);
});

test('#11103 the program flash\'s bytes of a .hex: neither the boot flash\'s nor the configuration words\'', () => {
  const hex = ':020000041D00DD\n:0400000001020304F2\n:10FFF00000000000000000000000000000000000001\n:020000041D07D6\n:02FFFE000102FE\n:020000041FC01B\n:0400000001020304F2\n:00000001FF\n';
  assert.equal(bytesIn(hex, 0x1d000000, 524288), 4 + 16 + 2);
  assert.equal(bytesIn(hex, 0x1fc00000, 12288), 4);
  assert.equal(bytesIn('', 0, 16), 0);
});

// the driver with tools made here: cc1 leaves the source as it is (after its line marker, with -E), as makes an object of the
// source's __ISR lines, ld keeps its arguments; each tool's runs in `ran`
test('#11103 a build: #pragma config read by itself and blank for the compiler, two handlers of a vector an error, nothing linked then', async () => {
  const ran = [], decode = (b) => new TextDecoder().decode(b), after = (args, o) => args[args.indexOf(o) + 1];
  globalThis.silinxMipsTool = (args, files, name) => {
    const [out, input] = [`/w/${after(args, '-o')}`, args.find((a) => /^\w+\.(c|s|S)(\.s)?$/.test(a) && a !== after(args, '-o') && a !== after(args, '-dumpbase'))], text = files[`/w/${args.find((a) => /\.c$/.test(a)) ?? input}`];
    ran.push([name, args, text && name !== 'ld' ? decode(text) : '']);
    if (name === 'cc1') files[out] = new TextEncoder().encode((args.includes('-E') ? `# 1 "${args.find((a) => /\.c$/.test(a))}"\n` : '') + decode(text));
    else if (name === 'as') { const isr = [...decode(files[`/w/${args.at(-1)}`]).matchAll(/__ISR\((\d+)\) (\w+)/g)]; files[out] = object([...new Set(isr.map((m) => `.isr.${m[1]}`))], isr.map((m) => ({ name: m[2], section: `.isr.${m[1]}`, type: 2, value: 0, size: 8 }))); } else if (name === 'ld') files[out] = object([], []);
    else files['/w/program.hex'] = new TextEncoder().encode(':020000041D00DD\n:0400000001020304F2\n:00000001FF\n');
    return 0;
  };
  const tool = `var createTool = async (o) => { const files = {}, FS = { mkdirTree() {}, chdir() {}, writeFile: (p, b) => { files[p] = b; }, readFile: (p) => files[p], isDir: () => false, stat: () => ({ mode: 0 }),
    readdir: () => Object.keys(files).filter((p) => p.startsWith('/w/')).map((p) => p.slice(3)) }; return { FS, callMain: (args) => globalThis.silinxMipsTool(args, files, o.thisProgram.replace('mipsel-elf-', '')) }; };`;
  const enc = (t) => new TextEncoder().encode(t), wasm = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);
  const gcc = await createMipsGcc({ read: (p) => (p === 'manifest.json' ? enc('{"files":[]}') : p.endsWith('.js') ? enc(tool) : wasm) });
  try {
    const one = { 'main.c': '#pragma config FWDTEN = OFF\nint main(void) { return 0; }\nvoid __ISR(4) t1(void) { }\n', 'notes.txt': '#pragma config NO = NO\n' };
    const r = await gcc.build({ files: one, debug: false });
    assert.deepEqual([r.ok, r.size, r.data, r.config.DEVCFG1 >>> 0], [true, 4, 0, 0xff7fffff]);
    assert.equal(r.log, 'Program: 4 bytes of pic32mx360f512l\'s 524288 (0%), static data 0 bytes of its 32768 of RAM (0%)\n');
    assert.deepEqual(ran.map((x) => x[0]), ['cc1', 'cc1', 'as', 'ld', 'objcopy']);
    assert.match(ran[0][2], /^#pragma config FWDTEN = OFF\n/, 'the preprocessor\'s has the pragma');
    assert.match(ran[1][2], /^ {27}\nint main/, 'the compiler\'s has not, its lines where they were');
    assert.ok(ran[3][1].includes('--defsym=__DEVCFG1=0xff7fffff') && ran[3][1].includes('--defsym=__DEVCFG0=0x7fffffff'));
    // no such line: no preprocessing apart, the words as erased
    ran.length = 0;
    assert.equal((await gcc.build({ files: { 'main.c': 'int main(void) { return 0; }\n' } })).config.DEVCFG1 >>> 0, 0xffffffff);
    assert.deepEqual(ran.map((x) => x[0]), ['cc1', 'as', 'ld', 'objcopy']);
    // the build's own errors: every one said, nothing linked
    ran.length = 0;
    const two = await gcc.build({ files: { 'a.c': 'void __ISR(4) one(void) { }\n', 'b.c': '\n#pragma config FWDTEN = NO\nvoid __ISR(4) two(void) { }\nvoid __ISR(8) three(void) { }\n' } });
    assert.deepEqual([two.ok, two.hex, two.config], [false, null, null]);
    assert.deepEqual(two.log.trim().split('\n'), ["b.c:2: error: #pragma config: 'NO' is no value of FWDTEN (OFF, ON)", 'b.c: error: vector 4 has two interrupt handlers (__ISR): one (a.c) and two']);
    assert.ok(!ran.some((x) => x[0] === 'ld'));
  } finally { delete globalThis.silinxMipsTool; }
});
