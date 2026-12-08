// The examples' processors' programs built by the real compilers (#6019): every Zynq node's PS program (its ps/: uart-zynq,
// regs-zynq) linked by arm-none-eabi-gcc with Compile PS Program, and by the browser editions' clang and lld
// (@silinx/clang-arm in WebAssembly, run in Node here, #5904): no warning, gcc's sections and entry, every PIC24 node's program (uart-fpga-pic24's
// lcd_uart.asm, in xc16-as's syntax, #5931) by XC16 (xc16Build: Compile Firmware's for C, since #5932 silinx-pic24's
// assembler builds an assembly program, #6320), each with its exact warnings (none, but an
// assembly program's config directive's: assembly has no #pragma config); XC16's .hex run on silinx-pic24 on the
// Explorer 16/32 beside the example's own .hex (Silinx's PIC24 assembler's build of the same source, its model): the
// same text on the USB-UART, the same LCD, the same LEDs, before and after characters typed on the terminal. The
// compilers: this computer's, or their images (SILINX_TEST_COMPILERS, test/compilers-lib.mjs: this computer's Docker,
// the ISE runner's nightly, or the ISE machine's over ssh); skipped, said why, without them, failed when asked for.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig, ROOT } from './server-helpers.js';
import { assertThere, compilersConfig, microchipOnly, skipWithout } from './compilers-lib.mjs';
import { readSystem, systemFileOf } from '../core/system-doc.js';
import { psOfBoard } from '../core/zynq-ps.js';
import { isPic24 } from '../core/xc16-compile.js';
import { Explorer1632, Pic24Node } from '../packages/silinx-pic24/src/index.js';
import { assemblePic24Node, nodePic24Assembly } from '../core/pic24-asm-node.js';
import { localPsProgram } from '../web/js/api-local-ps.js';

const tmp = await scratchEnv('silinx-examples-compilers-');
await writeConfig({ mode: 'silinx', ...compilersConfig() });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { detectArmGcc, startPsCompile } = await import('../server/zynq-ps-compile.js');
const { detectXc16, xc16Build } = await import('../server/xc16-compile.js');

// the examples' System nodes: [example, node]
const EX = path.join(ROOT, 'examples');
// (each System example's nodes, from its bench, #6477)
const NODES = fs.readdirSync(EX).sort().flatMap((ex) => {
  const f = systemFileOf(fs.readdirSync(path.join(EX, ex), { recursive: true }).map((x) => String(x).split(path.sep).join('/')));
  return f ? readSystem(fs.readFileSync(path.join(EX, ex, f), 'utf8'), { path: f }).system.nodes.map((n) => [ex, n]) : [];
});
const ZYNQ = NODES.filter(([, n]) => n.kind === 'fpga' && psOfBoard(n.board, n.variant) && n.ps);
const PIC24 = NODES.filter(([, n]) => isPic24(n));
// (found before the first test: a test started by a later top-level await would see after()'s clean-up)
const [gcc, xc16] = [await detectArmGcc(), await detectXc16()];

test('#6019 the examples\' processors\' nodes: the Zynq\'s with a PS program, the PIC24\'s', () => {
  assert.deepEqual(ZYNQ.map(([ex, n]) => `${ex}.${n.id}`), ['regs-zynq.zybo', 'uart-zynq.zybo']);
  assert.deepEqual(PIC24.map(([ex, n]) => `${ex}.${n.id}`), ['blinky-pic24.pic', 'clock-pic24.pic', 'lock-pic24.pic', 'stopwatch-pic24.pic', 'traffic-pic24.pic', 'uart-fpga-pic24.pic']);   // (the Explorer 16/32's own, #5874)
});

// what a run shows at its end (board()'s): the USB-UART's text, the LCD's, a LED lit; the uart-fpga-pic24 example all
// three, the Explorer 16/32's own (#5874) the LCD and the LEDs, no text (#6102: the check asked for text and the LCD)
const shows = (r) => r.seen[1].text.length > 0 || !!r.seen[1].lcd.join('').trim() || r.seen[1].leds.length > 0;

const errorsAndWarnings = (j) => j.lines.filter((l) => /^(ERROR|WARNING)/.test(l));
// XC16's warnings on the PIC24 examples' programs: xc16-as deprecates the config directive, which an assembly program has
// no other way to say (#pragma config is C's): one a word, FWDT's (line 9) and FICD's (line 10, the JTAG port off, #6027)
const deprecated = (file, lines) => lines.map((n) => `WARNING: pic/${file}.s:${n}: DEPRECATED. Please use #pragma config in a C file`);
const XC16_WARNINGS = { 'uart-fpga-pic24': deprecated('lcd_uart', [9, 10]),
  // (the Explorer 16/32's examples, #5874: their config lines)
  'blinky-pic24': deprecated('blinky', [12, 13]), 'traffic-pic24': deprecated('traffic', [15, 16]), 'stopwatch-pic24': deprecated('stopwatch', [14, 15]),
  'clock-pic24': deprecated('clock', [15, 16]), 'lock-pic24': deprecated('lock', [15, 16]) };

test('#6019 every Zynq example\'s PS program linked by arm-none-eabi-gcc with no warning, its ELF in the on-chip memory', { skip: skipWithout(gcc, 'arm-none-eabi-gcc'), timeout: 600000 }, async () => {
  assertThere(gcc, 'arm-none-eabi-gcc');
  for (const [ex, n] of ZYNQ) {
    const name = `${ex}-ps`;
    await P.createProject({ name, template: ex });
    const j = await waitJob(jobs, (await startPsCompile(name, { node: n.id })).id, { timeoutMs: 280000 });
    assert.equal(j.status, 'ok', `${ex}: ${j.lines.join('\n')}`);
    assert.deepEqual(errorsAndWarnings(j), [], `${ex}: no warning`);
    assert.match(j.lines.at(-1), new RegExp(`^System node ${n.id}: its PS program build/nodes/${n.id}/ps/out/${n.id}\\.elf, \\d+ bytes loaded in the on-chip memory`), ex);
  }
});

// an ELF32's sections loaded in memory (SHF_ALLOC), in its order: [name, address, size]; its entry
function allocSections(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const [shoff, shentsize, shnum, shstrndx] = [v.getUint32(32, true), v.getUint16(46, true), v.getUint16(48, true), v.getUint16(50, true)];
  const sh = (i) => { const o = shoff + i * shentsize; return { name: v.getUint32(o, true), flags: v.getUint32(o + 8, true), addr: v.getUint32(o + 12, true), off: v.getUint32(o + 16, true), size: v.getUint32(o + 20, true) }; };
  const str = sh(shstrndx);
  const nameAt = (n) => { let e = str.off + n; while (bytes[e]) e++; return new TextDecoder().decode(bytes.subarray(str.off + n, e)); };
  const sections = Array.from({ length: shnum }, (_, i) => sh(i)).filter((x) => x.flags & 2).map((x) => [nameAt(x.name), x.addr, x.size]);
  return { entry: v.getUint32(24, true), sections };
}

// @silinx/clang-arm run in Node as the flow's worker runs it (web/js/clang-browser.js's runClangIn): clang or ld.lld on a file tree
const clangArm = await import('@silinx/clang-arm');
async function runClangArm({ tool, args, tree }) {
  let text = '';
  const dec = new TextDecoder(), out = (b) => { if (b) text += dec.decode(b, { stream: true }); };
  const opts = { stdout: out, stderr: out, decodeASCII: false };
  try {
    return { ok: true, code: 0, text, files: await (tool === 'clang' ? clangArm.runClang(['clang', ...args], tree, opts) : clangArm.commands['ld.lld'](args, tree, opts)) };
  } catch (e) {
    if (typeof e?.code === 'number' && e.files) return { ok: true, code: e.code, text, files: e.files };
    throw e;
  }
}
// an example's PS program compiled by the browser editions' job (web/js/api-local-ps.js) on the example's files
async function clangJob(ex, node) {
  const dir = path.join(EX, ex), files = {};
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else files[path.relative(dir, f).split(path.sep).join('/')] = fs.readFileSync(f, 'utf8'); } })(dir);
  const json = { ...JSON.parse(files['silinx.json']), trusted: true };
  const all = new Map(), builds = new Map();
  const ps = localPsProgram({ store: () => ({ kind: 'browser', load: async () => ({ json, files }) }), addJob: (j) => { all.set(j.id, j); return j; }, jobId: () => `clang-${all.size + 1}`,
    buildOf: (n) => { if (!builds.has(n)) builds.set(n, { files: {} }); return builds.get(n); }, run: runClangArm });
  const j = all.get((await ps(ex, node)).job);
  while (j.status === 'running') await new Promise((r) => setTimeout(r, 10));
  return { job: j, elf: builds.get(ex)?.files[`build/nodes/${node}/ps/out/${node}.elf`] };
}
// Silinx's linker script's sections, in its order: no .ARM.exidx (discarded, #5904), no .data in the examples
const PS_SECTIONS = ['.text', '.rodata', '.bss', '.stack'];

test('#5904 every Zynq example\'s PS program compiled by clang and lld in WebAssembly (the browser editions\') with no warning, its ELF in the on-chip memory with Silinx\'s sections', { timeout: 120000 }, async () => {
  for (const [ex, n] of ZYNQ) {
    const { job, elf } = await clangJob(ex, n.id);
    assert.equal(job.status, 'ok', `${ex}: ${job.error} ${job.lines.join('\n')}`);
    assert.deepEqual(errorsAndWarnings(job), [], `${ex}: no warning`);
    assert.match(job.lines[0], /by clang and lld \(LLVM 22\.1\.0, in WebAssembly\) in this browser/, ex);
    assert.match(job.lines.at(-1), new RegExp(`^System node ${n.id}: its PS program build/nodes/${n.id}/ps/out/${n.id}\\.elf, \\d+ bytes loaded in the on-chip memory`), ex);
    const { entry, sections } = allocSections(elf);
    assert.equal(entry, 0, ex);
    assert.deepEqual(sections.map(([name]) => name), PS_SECTIONS, ex);
    assert.ok(sections.every(([, a, size]) => a + size <= 0x30000), `${ex}: in the OCM`);
  }
});

test('#5904 clang\'s and arm-none-eabi-gcc\'s ELF of every Zynq example: the same sections, in the same order, the same entry', { skip: skipWithout(gcc, 'arm-none-eabi-gcc'), timeout: 600000 }, async () => {
  assertThere(gcc, 'arm-none-eabi-gcc');
  for (const [ex, n] of ZYNQ) {
    const name = `${ex}-ps-gcc`;
    await P.createProject({ name, template: ex });
    const j = await waitJob(jobs, (await startPsCompile(name, { node: n.id })).id, { timeoutMs: 280000 });
    assert.equal(j.status, 'ok', `${ex}: ${j.lines.join('\n')}`);
    const g = allocSections(new Uint8Array(fs.readFileSync(path.join(P.projectDir(name), `build/nodes/${n.id}/ps/out/${n.id}.elf`))));
    const c = allocSections((await clangJob(ex, n.id)).elf);
    assert.deepEqual(c.sections.map(([s]) => s), g.sections.map(([s]) => s), ex);
    assert.deepEqual(g.sections.map(([s]) => s), PS_SECTIONS, ex);
    assert.equal(c.entry, g.entry, ex);
  }
});

// what the Explorer 16/32 shows of a .hex run: the USB-UART's text, the LCD, the LEDs at 40 ms, then at 120 ms with
// characters typed on the terminal at 50 ms; the emulator's warnings (no XC16 needed: the examples' own .hex too, #6102)
// (an example's own .hex: its .asm built by Silinx's PIC24 assembler, as a run builds it, #7787: none shipped)
function ownHex(ex, n) {
  const files = fs.readdirSync(path.join(EX, ex, n.id)).map(f => `${n.id}/${f}`);
  const prog = nodePic24Assembly(n, files);
  const r = assemblePic24Node(n, prog, fs.readFileSync(path.join(EX, ex, prog.main), 'utf8'));
  assert.equal(r.ok, true, `${ex}: ${r.error}`);
  return r.hex;
}
function board(hex) {
  const node = new Pic24Node({ hex });
  const b = new Explorer1632(node.device);
  const term = b.usbUart(9600);
  const lit = () => Object.entries(b.leds()).filter(([, on]) => on).map(([d]) => d);
  const seen = [];
  node.run(40e9);
  seen.push({ text: term.text, lcd: b.lcd.lines(), leds: lit() });
  node.run(50e9);
  term.type('Silinx\n');
  node.run(120e9);
  seen.push({ text: term.text, lcd: b.lcd.lines(), leds: lit() });
  return { seen, said: node.messages().filter((m) => m.kind !== 'info').map((m) => m.text) };
}

test('#6102 every PIC24 example\'s own .hex runs on silinx-pic24 with no warning and shows something (with no XC16): the uart-fpga-pic24 example text, its LCD, its LEDs; the Explorer\'s own its LCD and LEDs, no text', () => {
  const seen = PIC24.map(([ex, n]) => {
    const r = board(ownHex(ex, n));
    assert.deepEqual(r.said, [], `${ex}: no warning`);
    assert.ok(shows(r), `${ex}: it shows something`);
    return [ex, r.seen[1].text.length > 0, !!r.seen[1].lcd.join('').trim(), r.seen[1].leds.length > 0];
  });
  assert.deepEqual(seen, [['blinky-pic24', false, true, true], ['clock-pic24', false, true, true], ['lock-pic24', false, true, true], ['stopwatch-pic24', false, true, false],
    ['traffic-pic24', false, true, true], ['uart-fpga-pic24', true, true, true]]);
});

test('#6019 every PIC24 example\'s program built by XC16 with its exact warnings, its .hex run on silinx-pic24 as the example\'s own .hex is', { skip: microchipOnly(xc16) || skipWithout(xc16, 'XC16'), timeout: 600000 }, async () => {
  assertThere(xc16, 'XC16');
  for (const [ex, n] of PIC24) {
    const name = `${ex}-fw`;
    await P.createProject({ name, template: ex });
    const model = ownHex(ex, n);
    // (an assembly program in xc16-as's syntax, a .asm: XC16's assembly is a .s)
    const dir = path.join(P.projectDir(name), n.id);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.asm'))) {
      await P.writeFile(name, `${n.id}/${f.replace(/\.asm$/, '.s')}`, fs.readFileSync(path.join(dir, f), 'utf8'));
      await P.deleteFile(name, `${n.id}/${f}`);
    }
    // (by XC16 itself: Compile Firmware assembles a node's assembly with silinx-pic24's assembler, #5932, #6320)
    const files = await P.fileTree(name);
    const j = await waitJob(jobs, jobs.createJob('firmware', (job) => xc16Build(job, name, n, files, xc16)).id, { timeoutMs: 280000 });
    assert.equal(j.status, 'ok', `${ex}: ${j.lines.join('\n')}`);
    assert.ok(j.lines.some((l) => l.startsWith(`System node ${n.id}: its program (1 C and assembly file(s) of ${n.id}/) for the PIC24FJ1024GB610 (Explorer 16/32), by XC16`)), `${ex}: built by XC16: ${j.lines.join('\n')}`);
    assert.deepEqual(errorsAndWarnings(j), XC16_WARNINGS[ex] ?? [], `${ex}: its warnings`);
    const built = fs.readFileSync(path.join(P.projectDir(name), n.firmware), 'utf8');
    const [got, want] = [board(built), board(model)];
    assert.deepEqual(want.said, [], `${ex}: the example's own .hex runs with no warning`);
    assert.ok(shows(want), `${ex}: its model shows something`);
    assert.deepEqual(got, want, `${ex}: XC16's .hex runs as the example's`);
  }
});
