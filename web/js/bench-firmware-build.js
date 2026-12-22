// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller device's program built in the page (the browser edition), its lines given to whoever runs it: its own
// Build (web/js/bench-firmware-ui.js) and Build All (web/js/api-local-build.js, #7988), as the local server's compileOne and
// its like (server/avr-compile.js, server/xc16-compile.js, server/*-device-build.js) are its Build's and Build All's: an
// Arduino's .asm by Silinx's AVR assembler (#5933), its sketch by avr-gcc (#5934); a PIC24's assembly by silinx-pic24's
// (#5932), its C by Silinx's XC16 (#7813); an STM32's (#6647) and a Raspberry Pi Pico's C (#9231) by clang-arm, an MSP430's
// by msp430-elf-gcc (#6648), each in WebAssembly in its worker; a Python device's checked (#6542), a micro:bit's .hex made
// (#6646). Its .hex, its debugger's ELF, its memory report and the record of what it is built from written in the project,
// its firmware set on the bench when it had none.
import { readBenchModel, systemFileText } from '../../core/bench-doc.js';
import { changeNode } from '../../core/bench-edit.js';
import { assembleNode, nodeAssembly, nodeSketch } from '../../core/avr-compile.js';
import { debugElfPath, elfText } from '../../core/c-debug.js';
import { nodePic24Assembly } from '../../core/pic24-asm-program.js';   // (its assembler loaded on first use, #6302)
import { isPic24, nodeProgram } from '../../core/xc16-compile.js';
import { buildRecord, buildRecordPath, isMsp430, isRp2040C, isStm32, nodeMsp430, nodeRp2040, nodeStm32, systemBuildPlan } from '../../core/bench-plan.js';
import { textHashes } from '../../core/bench-plan-read.js';
import { isPythonNode } from '../../core/python-build.js';
import { firmwareMemory, memoryReportPath, memoryReportText, withMemory } from '../../core/mcu-memory.js';
import { textTag } from '../../core/text-tag.js';

/** The page's toolchains, each loaded by its first build (`log(line)`: its download's lines; `signal`: Stop's); a test's own. */
const PAGE_TOOLS = {
  avrGcc: async (log) => (await import('./avr-gcc-browser.js')).browserAvrGcc({ log }),
  msp430Gcc: async (log) => (await import('./msp430-gcc-browser.js')).browserMsp430Gcc({ log }),
  xc16: async (log) => (await import('./xc16-browser.js')).browserXc16({ log }),
  // (clang's and ld.lld's steps in the flow's worker, as core/stm32-clang.js's runner)
  clang: async (log, signal) => async (tool, args, tree) => {
    const r = await (await import('./open-flow-browser.js')).runBrowserClang({ tool, args, tree, onLine: log, signal });
    return r.ok ? { ok: r.code === 0, output: r.text, tree: r.files } : { ok: false, output: r.error };
  },
  // (MicroPython's firmware for the micro:bit: the local server's, /vendor/microbit/)
  microbitFirmware: async () => {
    const { MICROBIT_FIRMWARE } = await import('../../core/microbit-firmware.js');
    const res = await fetch(`/vendor/microbit/${MICROBIT_FIRMWARE.file}`);
    if (!res.ok) throw new Error(`MicroPython's firmware for the micro:bit is the local server's (${(await res.json().catch(() => ({}))).error || `HTTP ${res.status}`})`);
    return res.text();
  },
};

/** What the device `node` builds among the project's paths `files`: { kind, prog } (its program, core/'s), { error }, or
 *  null (no program). */
export function nodeProgramOf(node, files) {
  const of = (kind, prog) => (prog.error ? { error: prog.error } : { kind, prog });
  if (isRp2040C(node)) return of('rp2040', nodeRp2040(node, files));
  if (isPythonNode(node)) return { kind: 'python', prog: { files } };
  if (isStm32(node)) return of('stm32', nodeStm32(node, files));
  if (isMsp430(node)) return of('msp430', nodeMsp430(node, files));
  if (isPic24(node)) {
    const asm = nodePic24Assembly(node, files);
    return asm ? of('pic24-asm', asm) : of('pic24-c', nodeProgram(node, files));
  }
  const asm = nodeAssembly(node, files);
  if (asm) return { kind: 'avr-asm', prog: asm };
  const sketch = nodeSketch(node, files);
  return sketch.error ? null : { kind: 'sketch', prog: sketch };
}

const cancelled = () => Object.assign(new Error('cancelled by user'), { cancelled: true });
// `work` (a promise), or a throw as soon as `signal` stops it (a compiler's worker finishes its build, its result dropped)
function untilStop(work, signal) {
  if (!signal) return work;
  if (signal.aborted) { work.catch(() => {}); return Promise.reject(cancelled()); }
  return new Promise((resolve, reject) => {
    const stop = () => reject(cancelled());
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

// a drawing's unit its program does not call (#7197), a pin two of them take (#7239): said by its build
async function sayUncalled({ node, files, read, log }) {
  const U = await import('../../core/device-units.js');
  const texts = Object.fromEntries(await Promise.all(U.unitSources(files, node.id).map(async (f) => [f, await read(f).catch(() => '')])));
  for (const u of U.uncalledUnits(texts)) log(U.uncalledLine(u, node.id));
  for (const w of U.pinClashes(node.id, U.unitsOf(texts))) log(`WARNING: ${w}`);
}

// the drawn modules it lists from outside its folder (#7193, #7388, #7842): their code made for its pins
async function listedUnits({ node, files, read, log, preferred }) {
  const listed = await (await import('../../core/listed-code.js')).listedCode(node, files, read, preferred);
  for (const l of [...listed.lines, ...listed.errors]) log(l);
  if (listed.errors.length) throw new Error(`${node.id}: a module it lists is not made (${listed.errors.length} error(s))`);
  return listed.units;
}

// the program `prog` of the kind `kind` compiled or assembled: core/'s result { ok, lines, hex, elf, memory, error }
async function compile(kind, prog, ctx) {
  const { node, read, log, signal, tools } = ctx;
  if (kind === 'avr-asm') {
    const r = assembleNode(node, prog, await read(prog.main));
    return r.ok ? withMemory(r, firmwareMemory(node, { flash: r.size, assembly: true })) : r;
  }
  if (kind === 'pic24-asm') return (await import('../../core/pic24-asm-device.js')).assemblePic24Node(node, prog, await read(prog.main));
  if (kind === 'sketch') {
    const extra = await listedUnits(ctx);
    await sayUncalled(ctx);
    return (await import('../../core/avr-sketch-build.js')).buildNodeSketch(await tools.avrGcc(log), node, { ...prog, extra }, read);
  }
  if (kind === 'pic24-c') {
    await sayUncalled(ctx);
    const units = await listedUnits(ctx);
    return (await import('../../core/xc16-open-build.js')).buildPic24Node(await tools.xc16(log), node, prog, read, units);
  }
  const units = await listedUnits(ctx);
  const own = (await import('../../core/listed-code.js')).withListed(node.id, prog.sources, read, units), all = { ...prog, sources: own.sources };
  if (kind === 'msp430') return (await import('../../core/msp430-device-build.js')).buildMsp430Node(await tools.msp430Gcc(log), node, all, own.read);
  const run = await tools.clang(log, signal);
  if (kind === 'rp2040') return (await import('../../core/rp2040-device-build.js')).buildRp2040Node(node, all, own.read, run);
  return (await import('../../core/stm32-device-build.js')).buildStm32Node(node, all, own.read, run);
}

// a Python device's program checked by MicroPython's compiler (when this page has it) and measured, a micro:bit's .hex made
async function checkPythonNode({ node, files, read, write, log, signal, preferred, tools }) {
  const [{ checkPython }, { buildPythonNode }, M] = await Promise.all([import('../../core/py-check.js'), import('../../core/python-build.js'), import('../../core/microbit-build.js')]);
  const r = await untilStop(buildPythonNode(node, files, read, (t, f) => checkPython(t, f).catch(() => null), preferred), signal);
  for (const l of r.lines) log(l);
  if (!r.ok) return { ok: false, error: r.error };
  await write(memoryReportPath(node.id), memoryReportText(r.memory));
  if (!M.isMicrobitNode(node)) return { ok: true, hex: null };
  const record = await recordOf(node, files, read);
  const h = await untilStop(M.buildMicrobitHex(node, files, read, tools.microbitFirmware), signal);
  for (const l of h.lines) log(l);
  if (!h.ok) return { ok: false, error: h.error, said: true };
  await write(h.path, h.hex);
  await write(buildRecordPath(node), record);
  return { ok: true, hex: h.path };
}

// the record (its text) of what the device's build is made from, its sources the plan's, as they are now (#7787)
async function recordOf(node, files, read) {
  const e = systemBuildPlan({ nodes: [node] }, { files }).nodes[0], sources = e?.sources ?? [];
  return JSON.stringify(buildRecord(node, sources, await textHashes(sources, read)), null, 2) + '\n';
}

/**
 * The microcontroller device `node` of the bench `file` built: `project` its project's name, `files` the project's paths,
 * `read(path)` and `write(path, text, opts)` its files, `log(line)` the run's lines, `preferred` the project's Preferred Language,
 * `signal` Stop's (nothing written after it: a throw, `cancelled`), `tools` the toolchains (the page's). Its result
 * { ok, hex } or { ok: false, error, said (its ERROR line written already) }; throws why it could not run.
 */
export async function buildDeviceProgram({ project, file, node, files, read, write, log, preferred = null, signal = null, tools = {} }) {
  const ctx = { node, files, read, write, log, preferred, signal, tools: { ...PAGE_TOOLS, ...tools } };
  const p = nodeProgramOf(node, files);
  if (!p || p.error) throw new Error(p?.error ?? `${node.id}: no program in its folder ${node.id}/`);
  if (p.kind === 'python') return checkPythonNode(ctx);
  const { hex } = p.prog;
  const record = await recordOf({ ...node, firmware: node.firmware || hex }, files, read);
  const r = await untilStop(compile(p.kind, p.prog, ctx), signal);
  for (const l of r.lines) log(l);
  if (!r.ok) return { ok: false, error: r.error };
  await write(hex, r.hex);
  if (r.elf) await write(debugElfPath(node.id), elfText(r.elf));   // (its debugger's, #6618)
  await write(memoryReportPath(node.id), memoryReportText(r.memory));
  await write(buildRecordPath(node), record);
  if (!node.firmware) {
    // (the bench read again: a change of it during the build kept, as the local server's, #9394)
    const now = await read(file).catch(() => ''), sys = readBenchModel(now, { path: file, project }).system;
    const c = sys ? changeNode(sys, node.id, { firmware: hex }) : { error: 'not read' };
    if (!c.error) { await write(file, systemFileText(file, c.system, now), { ifMatch: textTag(now) }); log(`${node.id}: its firmware set to ${hex} in ${file}.`); }
  }
  return { ok: true, hex };
}
