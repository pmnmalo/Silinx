// A Zynq's PS program compiled in the browser edition (#5904; core/zynq-ps-clang.js, web/js/api-local-ps.js): clang's
// arguments (gcc's options for the Cortex-A9, Silinx's startup and linker script or the user's, ld.lld with picolibc and
// compiler-rt's builtins), its file tree, its and ld.lld's messages as the console's lines (by the project's file and
// line, the OCM overflowed said as gcc's is), the browser edition's job (the server's refusals and lines, its ELF kept in
// the build) on a stand-in clang. With @silinx/clang-arm (clang and lld in WebAssembly, run in Node here): the examples'
// PS programs (uart-zynq's, regs-zynq's) and the starter compiled with no warning, their ELF in the OCM; against
// arm-none-eabi-gcc's ELF of the same sources, where it is installed or its image asked for (#6019): the same sections
// and the same entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { PS_CFLAGS, PS_LINKER_SCRIPT, PS_STARTUP, psProgram, psFileOf } from '../core/zynq-ps-compile.js';
import { CLANG_LIBDIR, CLANG_TARGET, psClangMessages, psClangSteps, psClangTree } from '../core/zynq-ps-clang.js';
import { localPsProgram } from '../web/js/api-local-ps.js';
import { writeElf32 } from './fixtures/arm-gcc-stub/elf.mjs';
import { clangRun } from './stm32-lib.mjs';

const zybo = { id: 'zybo', kind: 'fpga', board: 'zybo-z7', variant: '20' };
const B = new Uint8Array([0xfe, 0xff, 0xff, 0xea]);

test('#5904 clang\'s and ld.lld\'s steps: each file compiled with gcc\'s options for the Cortex-A9 to its object, then linked by ld.lld with picolibc and compiler-rt\'s builtins; Silinx\'s startup and linker script or the user\'s', () => {
  assert.deepEqual([CLANG_TARGET, CLANG_LIBDIR], ['armv7a-none-eabi', '/usr/arm-none-eabi/lib']);
  assert.deepEqual(PS_CFLAGS, ['-mcpu=cortex-a9', '-marm', '-mfloat-abi=soft', '-mno-unaligned-access', '-O2', '-g', '-Wall', '-ffreestanding']);
  const cc = (u, o) => ({ tool: 'clang', args: ['--target=armv7a-none-eabi', ...PS_CFLAGS, '-gno-key-instructions', '-c', u, '-o', o] });   // (clang's own: each line a breakpoint's, #4690)
  const link = ['-L/usr/arm-none-eabi/lib', '--start-group', '-lc', '-lclang_rt.builtins', '--end-group', '-o', 'out/zybo.elf', '-Map=out/zybo.map'];
  const prog = psProgram(zybo, ['zybo/ps/main.c', 'zybo/ps/lib/util.c']);
  assert.deepEqual(psClangSteps({ prog, units: ['src/lib/util.c', 'src/main.c'] }), [
    cc('silinx/startup.S', 'out/obj/silinx_startup.S.o'), cc('src/lib/util.c', 'out/obj/src_lib_util.c.o'), cc('src/main.c', 'out/obj/src_main.c.o'),
    { tool: 'ld.lld', args: ['-T', 'silinx/ps.ld', 'out/obj/silinx_startup.S.o', 'out/obj/src_lib_util.c.o', 'out/obj/src_main.c.o', ...link] }]);
  // the user's startup and linker script; main.c's and main.S's objects two
  const own = psProgram(zybo, ['zybo/ps/main.c', 'zybo/ps/main.S', 'zybo/ps/startup.S', 'zybo/ps/my.ld']);
  assert.equal(own.startup, 'zybo/ps/startup.S');
  assert.deepEqual(psClangSteps({ prog: own, units: ['src/main.S', 'src/main.c', 'src/startup.S'] }), [
    cc('src/main.S', 'out/obj/src_main.S.o'), cc('src/main.c', 'out/obj/src_main.c.o'), cc('src/startup.S', 'out/obj/src_startup.S.o'),
    { tool: 'ld.lld', args: ['-T', 'src/my.ld', 'out/obj/src_main.S.o', 'out/obj/src_main.c.o', 'out/obj/src_startup.S.o', ...link] }]);
});

test('#5904 the file tree: the sources in src/ (their folders kept), Silinx\'s startup and linker script in silinx/, out/ and its obj/ empty', () => {
  const prog = psProgram(zybo, ['zybo/ps/main.c', 'zybo/ps/lib/uart.c', 'zybo/ps/lib/uart.h', 'zybo/ps/notes.txt']);
  assert.deepEqual(psClangTree(prog, { 'zybo/ps/main.c': 'M', 'zybo/ps/lib/uart.c': 'U', 'zybo/ps/lib/uart.h': 'H' }),
    { src: { 'main.c': 'M', lib: { 'uart.c': 'U', 'uart.h': 'H' } }, silinx: { 'startup.S': PS_STARTUP, 'ps.ld': PS_LINKER_SCRIPT }, out: { obj: {} } });
});

test('#5904 the messages: clang\'s by the project\'s file and line; ld.lld\'s undefined symbol by its reference; the OCM overflowed once, as gcc\'s; the driver\'s error; once each', () => {
  const prog = psProgram(zybo, ['zybo/ps/main.c']);
  const fileOf = (p) => psFileOf(p, '', prog);
  const text = [
    "src/main.c:4:7: warning: unused variable 'x' [-Wunused-variable]",
    '    4 |   int x;',
    "src/main.c:4:7: warning: unused variable 'x' [-Wunused-variable]",
    "silinx/startup.S:12:3: error: invalid instruction",
    'ld.lld: error: undefined symbol: uart_put',
    '>>> referenced by main.c:9 (src/main.c:9)',
    '>>>               /tmp/main-1.o:(main)',
    "ld.lld: error: section '.text' will not fit in region 'OCM': overflowed by 120 bytes",
    "ld.lld: error: section '.bss' will not fit in region 'OCM': overflowed by 120 bytes",
    'ld.lld: warning: src/my.ld:3: ignoring',
    'clang: error: linker command failed with exit code 1 (use -v to see invocation)'].join('\n');
  assert.deepEqual(psClangMessages(text, fileOf), {
    errors: ["ERROR: Silinx's startup.S:12:3: invalid instruction",
      "ERROR: the program does not fit in the on-chip memory's 192 KB (its stack's 16 KB included): 120 bytes too many",
      "ERROR: zybo/ps/main.c:9: undefined reference to `uart_put'",
      'ERROR: linker command failed with exit code 1 (use -v to see invocation)'],
    warnings: ["WARNING: zybo/ps/main.c:4:7: unused variable 'x' [-Wunused-variable]", 'WARNING: src/my.ld:3: ignoring'] });
  assert.deepEqual(psClangMessages(''), { errors: [], warnings: [] });
});

// the browser edition's job on a project of the store `files` (its silinx.json `json`), clang the stand-in `run`
async function localJob(json, files, node, run) {
  const jobs = new Map(), builds = new Map();
  let seq = 0;
  const store = { kind: 'browser', load: async () => ({ json, files }) };
  const ps = localPsProgram({ store: () => store, addJob: (j) => { jobs.set(j.id, j); return j; }, jobId: () => `local-${++seq}`,
    buildOf: (n) => { if (!builds.has(n)) builds.set(n, { files: {} }); return builds.get(n); }, run });
  const { job } = await ps('p', node);
  const j = jobs.get(job);
  while (j.status === 'running') await new Promise((r) => setTimeout(r, 5));
  return { job: j, build: builds.get('p')?.files || {} };
}
// (a single device project, its files in its device's folder: its node zybo_z7, its PS program in zybo_z7/ps/, #7200's step 3)
const BOARD = { name: 'p', version: 1, board: 'zybo-z7', boardVariant: '20', device: { family: 'zynq', part: 'xc7z020', package: 'clg400', speed: '-1' }, constraints: 'zybo_z7/constraints/top.xdc', files: [], trusted: true };

test('#5904 the browser edition\'s job: the server\'s first and last lines, the ELF kept in the build, clang\'s warning by file and line', async () => {
  const seen = [];
  const run = async ({ tool, args, tree }) => {
    seen.push({ tool, args, tree });
    if (tool === 'ld.lld') return { ok: true, code: 0, text: '', files: { ...tree, out: { ...tree.out, 'zybo_z7.elf': writeElf32([{ addr: 0, bytes: B, memsz: 0x4100 }]) } } };
    const warn = args.includes('src/main.c') ? "src/main.c:3:5: warning: unused variable 'n' [-Wunused-variable]\n" : '';
    return { ok: true, code: 0, text: warn, files: { ...tree, out: { ...tree.out, obj: { ...tree.out.obj, [args.at(-1).split('/').pop()]: new Uint8Array(1) } } } };
  };
  const { job, build } = await localJob(BOARD, { 'silinx.json': '{}', 'zybo_z7/ps/main.c': 'int main(void) { int n; return 0; }\n' }, null, run);
  assert.equal(job.status, 'ok', job.error);
  assert.deepEqual(job.lines, [
    "zybo_z7: its PS program (1 C and assembly file(s) of zybo_z7/ps/) for the Cortex-A9, by clang and lld (LLVM 22.1.0, in WebAssembly) in this browser, with Silinx's startup code and Silinx's linker script (the on-chip memory), in build/nodes/zybo_z7/ps/.",
    "WARNING: zybo_z7/ps/main.c:3:5: unused variable 'n' [-Wunused-variable]",
    'zybo_z7: its PS program build/nodes/zybo_z7/ps/out/zybo_z7.elf, 4 bytes loaded in the on-chip memory (16640 of its 192 KB used, its .bss and stack included), its entry 0x00000000.',
    'zybo_z7: its boot image build/nodes/zybo_z7/ps/out/BOOT.bin, 3072 bytes: in the root of a microSD card (FAT), the board\'s boot jumper on SD, it starts the program at power-on (not proved on a board yet).']);
  assert.deepEqual(Object.keys(build), ['build/nodes/zybo_z7/ps/out/zybo_z7.elf', 'build/nodes/zybo_z7/ps/built-from.json', 'build/nodes/zybo_z7/ps/out/BOOT.bin']);
  // (what it was compiled from, its source's hash: SHA-256's first 16 digits, #4690)
  assert.deepEqual(JSON.parse(build['build/nodes/zybo_z7/ps/built-from.json']),
    { sources: { 'zybo_z7/ps/main.c': createHash('sha256').update('int main(void) { int n; return 0; }\n').digest('hex').slice(0, 16) } });
  // startup.S and main.c compiled, then linked: each step on the tree the one before left
  assert.deepEqual(seen.map((s) => [s.tool, s.args.at(-1)]), [['clang', 'out/obj/silinx_startup.S.o'], ['clang', 'out/obj/src_main.c.o'], ['ld.lld', '-Map=out/zybo_z7.map']]);
  assert.equal(seen[0].tree.src['main.c'], 'int main(void) { int n; return 0; }\n');
  assert.deepEqual(Object.keys(seen[2].tree.out.obj), ['silinx_startup.S.o', 'src_main.c.o']);
});

test('#5904 the browser edition\'s job: an error by file and line, the job failed; an ELF outside the OCM refused; clang that did not run', async () => {
  const files = { 'zybo_z7/ps/main.c': 'int main(void) { return x; }\n' };
  const bad = await localJob(BOARD, files, null, async () => ({ ok: true, code: 1, text: "src/main.c:1:25: error: use of undeclared identifier 'x'\n", files: {} }));
  assert.equal(bad.job.status, 'error');
  assert.equal(bad.job.error, 'its PS program did not compile (1 error(s), 0 warning(s))');
  assert.equal(bad.job.lines[1], "ERROR: zybo_z7/ps/main.c:1:25: use of undeclared identifier 'x'");
  assert.deepEqual(bad.build, {});
  // the link failing: ld.lld's undefined symbol by its reference, no ELF
  const unlinked = await localJob(BOARD, files, null, async ({ tool, tree }) => (tool === 'clang' ? { ok: true, code: 0, text: '', files: tree }
    : { ok: true, code: 1, text: 'ld.lld: error: undefined symbol: uart_put\n>>> referenced by main.c:1 (src/main.c:1)\n>>>               out/obj/src_main.c.o:(main)\n', files: tree }));
  assert.equal(unlinked.job.error, 'its PS program did not compile (1 error(s), 0 warning(s))');
  assert.deepEqual(unlinked.job.lines.slice(1), ['ERROR: zybo_z7/ps/main.c:1: undefined reference to `uart_put\'']);
  assert.deepEqual(unlinked.build, {});
  const out = await localJob(BOARD, files, null, async ({ tree }) => ({ ok: true, code: 0, text: '', files: { ...tree, out: { 'zybo_z7.elf': writeElf32([{ addr: 0x100000, bytes: B }], { entry: 0x100000 }) } } }));
  assert.equal(out.job.error, "its ELF: a segment at 0x00100000–0x00100003, outside the on-chip memory's 0x00000000–0x0002FFFF (its linker script)");
  const none = await localJob(BOARD, files, null, async () => ({ ok: false, error: 'clang-arm could not be downloaded' }));
  assert.equal(none.job.error, 'clang did not run: clang-arm could not be downloaded');
});

test('#5904 the browser edition\'s refusals, the server\'s (core/zynq-ps-compile.js psNodeOfProject): untrusted, a node in a single device project, a board with no PS, no C', async () => {
  const run = async () => assert.fail('clang run');
  const refusal = (json, files, node) => localJob(json, files, node, run).then(() => null, (e) => e.message);
  assert.equal(await refusal({ ...BOARD, trusted: false }, { 'zybo_z7/ps/main.c': '' }, null), "project 'p' came from outside (imported): clang runs only once you trust it (Trust Project, in the console when the project opens)");
  assert.equal(await refusal(BOARD, { 'zybo_z7/ps/main.c': '' }, 'zybo'), "node: the project 'p' has one Zynq device: its PS program is compiled with no node");
  assert.equal(await refusal({ ...BOARD, board: 'basys3', boardVariant: null, device: { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' } }, { 'basys3/ps/main.c': '' }, null),
    "the project 'p' is not on a Zynq board (the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2, the Cora Z7): its board basys3 has no processing system");
  assert.equal(await refusal(BOARD, { 'zybo_z7/ps/readme.txt': '' }, null), 'zybo_z7: no C in its zybo_z7/ps/ (its PS program: a .c, Add Source\'s PS Program)');
  // (a project of before, its files at its root: its node fpga, its ps/ there)
  assert.equal(await refusal({ ...BOARD, constraints: 'top.xdc' }, { 'ps/readme.txt': '' }, null), 'fpga: no C in its ps/ (its PS program: a .c, Add Source\'s PS Program)');
});

// (the startup leaves the MMU off: the memory is Strongly-ordered, where an unaligned access is UNPREDICTABLE)
test('#9686 a packed structure\'s fields read and written byte by byte by @silinx/clang-arm, never by an unaligned word or halfword', async () => {
  const source = `struct __attribute__((packed)) S { char a; int b; short c; };
int word(struct S *s) { return s->b; }
int half(struct S *s) { return s->c; }
void put(struct S *s, int b, short c) { s->b = b; s->c = c; }
`;
  const accesses = async (flags) => {
    const built = await clangRun('clang', [`--target=${CLANG_TARGET}`, ...flags, '-c', 'main.c', '-o', 'main.o'], { 'main.c': source });
    assert.deepEqual([built.ok, built.output], [true, '']);
    const { ok, output } = await clangRun('objdump', ['-d', 'main.o'], built.tree);
    assert.equal(ok, true, output);
    return new Set(output.match(/\b(ldr|str)(b|h|sb|sh)?\b/g));
  };
  assert.deepEqual([...await accesses(PS_CFLAGS)].filter((i) => !/b$/.test(i)), []);
  assert.deepEqual([...await accesses(PS_CFLAGS)].sort(), ['ldrb', 'ldrsb', 'strb']);
  // (what it is without the option: the test sees the unaligned accesses)
  assert.deepEqual([...await accesses(PS_CFLAGS.filter((f) => f !== '-mno-unaligned-access'))].sort(), ['ldr', 'ldrsh', 'str', 'strh']);
});
