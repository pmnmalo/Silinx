// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A microcontroller device's program built in the page (the browser edition), its lines given to whoever runs it: its own
// Build (web/js/bench-firmware-ui.js) and Build All (web/js/api-local-build.js, #7988), as the local server's compileOne and
// its like (server/avr-compile.js, server/xc16-compile.js, server/*-device-build.js) are its Build's and Build All's: an
// Arduino's .asm by Silinx's AVR assembler (#5933), its sketch by avr-gcc (#5934); a PIC24's assembly by silinx-pic24's
// (#5932), its C by Silinx's XC16 (#7813); an STM32's (#6647) and a Raspberry Pi Pico's C (#9231) by clang-arm, an ESP32-C3's (#9232) by clang-riscv, an MSP430's
// by msp430-elf-gcc (#6648), a PIC32's by GNU GCC (#11103), each in WebAssembly in its worker; a Python device's checked (#6542), a micro:bit's .hex made
// (#6646). Its .hex, its debugger's ELF, its memory report and the record of what it is built from written in the project,
// its firmware set on the bench when it had none, or one made outside Silinx (#10453).
import { benchFileOf, readBenchModel, systemFileText } from '../../core/bench-doc.js';
import { deviceParts } from '../../core/device-identity.js';
import { changeNode } from '../../core/bench-edit.js';
import { debugElfPath, elfText } from '../../core/c-debug.js';
import { buildRecord, buildRecordPath, systemBuildPlan } from '../../core/bench-plan.js';
import { textHashes } from '../../core/bench-plan-read.js';
import { buildTarget, compileProgram, leftLine, nodeProgramOf } from '../../core/device-program-build.js';
import { memoryReportPath, memoryReportText } from '../../core/mcu-memory.js';
import { textTag } from '../../core/text-tag.js';

export { nodeProgramOf };

/** The page's toolchains, each loaded by its first build (`log(line)`: its download's lines; `signal`: Stop's); a test's own. An exercise's programs are
 *  built by them too (web/js/exercise-view.js, #7894). */
export const PAGE_TOOLS = {
  avrGcc: async (log) => (await import('./avr-gcc-browser.js')).browserAvrGcc({ log }),
  msp430Gcc: async (log) => (await import('./msp430-gcc-browser.js')).browserMsp430Gcc({ log }),
  mipsGcc: async (log) => (await import('./mips-gcc-browser.js')).browserMipsGcc({ log }),
  xc16: async (log) => (await import('./xc16-browser.js')).browserXc16({ log }),
  // (clang's and ld.lld's steps in the flow's worker, as core/stm32-clang.js's runner)
  clang: async (log, signal) => async (tool, args, tree) => {
    const r = await (await import('./open-flow-browser.js')).runBrowserClang({ tool, args, tree, onLine: log, signal });
    return r.ok ? { ok: r.code === 0, output: r.text, tree: r.files } : { ok: false, output: r.error };
  },
  // (the same for the RISC-V, an ESP32-C3's C, #9232)
  clangRiscv: async (log, signal) => async (tool, args, tree) => {
    const r = await (await import('./open-flow-browser.js')).runBrowserClang({ tool, args, tree, onLine: log, signal, pkg: 'clang-riscv' });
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

/** The part of the device `node` on the project's bench (#11362), or null: `files` the project's paths, `read(path)` their text. */
export async function partIn(node, files, read) {
  const circuits = {}, doc = benchFileOf(files);
  for (const f of files.filter((x) => x === doc || (/\.circ\.json$/i.test(x) && !x.startsWith('build/')))) circuits[f] = await Promise.resolve().then(() => read(f)).catch(() => '');
  return doc ? deviceParts(circuits[doc], circuits)[node.id] ?? null : null;
}

// the record (its text) of what the device's build is made from, its sources the plan's, as they are now (#7787)
async function recordOf(node, files, read) {
  const e = systemBuildPlan({ nodes: [node] }, { files }).nodes[0], sources = e?.sources ?? [];
  return JSON.stringify(buildRecord(node, sources, await textHashes(sources, read), await partIn(node, files, read)), null, 2) + '\n';
}

/**
 * The microcontroller device `node` of the bench `file` built: `project` its project's name, `files` the project's paths,
 * `read(path)` and `write(path, text, opts)` its files, `log(line)` the run's lines, `preferred` the project's Preferred Language,
 * `signal` Stop's (nothing written after it: a throw, `cancelled`), `tools` the toolchains (the page's). Its result
 * { ok, hex } or { ok: false, error, said (its ERROR line written already) }; throws why it could not run.
 */
export async function buildDeviceProgram({ project, file, node: own, files, read, write, log, preferred = null, signal = null, tools = {} }) {
  // (a firmware made outside Silinx is left as it is: the one made in its build/ is its own from then on, #10453)
  const { node, left } = await buildTarget(own, files, read);
  const ctx = { node, files, read, write, log, preferred, signal, tools: { ...PAGE_TOOLS, ...tools } };
  const p = nodeProgramOf(node, files);
  if (!p || p.error) throw new Error(p?.error ?? `${node.id}: no program in its folder ${node.id}/`);
  if (p.kind === 'python') return checkPythonNode(ctx);
  const { hex } = p.prog;
  const record = await recordOf({ ...node, firmware: node.firmware || hex }, files, read);
  const r = await untilStop(compileProgram(p.kind, p.prog, ctx), signal);
  for (const l of r.lines) log(l);
  if (!r.ok) return { ok: false, error: r.error };
  await write(hex, r.hex);
  if (r.elf) await write(debugElfPath(node.id), elfText(r.elf));   // (its debugger's, #6618)
  await write(memoryReportPath(node.id), memoryReportText(r.memory));
  await write(buildRecordPath(node), record);
  if (!node.firmware || left) {
    // (the bench read again: a change of it during the build kept, as the local server's, #9394)
    const now = await read(file).catch(() => ''), sys = readBenchModel(now, { path: file, project }).system;
    const c = sys ? changeNode(sys, node.id, { firmware: hex }) : { error: 'not read' };
    if (!c.error) { await write(file, systemFileText(file, c.system, now), { ifMatch: textTag(now) }); log(left ? leftLine(node.id, { hex, left }) : `${node.id}: its firmware set to ${hex} in ${file}.`); }
  }
  return { ok: true, hex };
}
