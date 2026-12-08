// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A PIC24 node's C built by Silinx's XC16 (#7813): Microchip's XC16 v2.10 in WebAssembly, the package @silinx/xc16
// (core/xc16-pin.js), in the browser edition's worker (web/js/xc16-worker.js) and on the local server alike
// (server/xc16-open.js): the steps Microchip's xc16-gcc would run for core/xc16-compile.js's xc16Commands (or Try it's
// xc16TryCommands), on the package's runtime: each unit compiled in its order (XC16_OPT, -g, -Wall), linked to
// out/<id>.elf (its map out/<id>.map), its .hex out/<id>.hex; and, in the page, the node's build as the console says it
// (buildPic24Node), its lines those of the local server's build (server/xc16-compile.js xc16Build).
//
// Isomorphic ES module, no DOM.
import { compileSteps, linkSteps } from '../packages/silinx-xc16/src/flags.js';
import { XC16_OPT, jtagWarning, pic24FileOf, xc16Messages } from './xc16-compile.js';
import { XC16_OPEN_NAME } from './xc16-pin.js';
import { TRY_HARNESS } from './try-c-pic24.js';
import { mcuBoard } from './system-doc.js';
import { relInNode } from './system-layout.js';
import { firmwareMemory, memoryLines, xc16Ram } from './mcu-memory.js';
import { parseHex } from '../packages/silinx-pic24/src/hex.js';
import { readConfig } from '../packages/silinx-pic24/src/config.js';
import { FLASH_END } from '../packages/silinx-pic24/src/device.js';

/**
 * The tools' steps ([{ tool, args }], the package's) that build the node `id`'s program for the device `mcpu`
 * ('24FJ1024GB610'): its `units` (src/…, in their order) compiled, linked with the package's runtime to out/<id>.elf, its
 * .hex; with a `harness` (Try it's caller, #6652), each unit's main() renamed (compiled, not run) and the caller linked.
 */
export function openXc16Steps({ id, mcpu, units, harness = null }) {
  const opts = { device: mcpu, debug: !harness, optimize: XC16_OPT };
  const jobs = units.map((u, i) => [u, harness ? `out/u${i}.o` : `out/${u.replace(/^src\//, '').replace(/[^\w.-]/g, '_')}.o`, harness ? ['-Dmain=__silinx_user_main'] : []]);
  if (harness) jobs.push([harness, 'out/try.o', []]);
  return [...jobs.flatMap(([src, obj, extra]) => compileSteps(src, obj, { ...opts, extra: ['-Wall', ...extra] })),
    ...linkSteps(jobs.map(([, obj]) => obj), { device: mcpu, elf: `out/${id}.elf` })];
}

/**
 * The steps run by `xc16` (createXc16's) on `work` (path → bytes or text: the build folder's src/ and the harness), one
 * after another, stopping at a failed one; each tool's lines to log(line). { code (0, or 1), out (the out/ files made:
 * path → bytes) }.
 */
export async function runOpenXc16Steps(xc16, steps, work, { log = () => {}, cancelled = () => false } = {}) {
  let files = { ...work, 'out/.keep': new Uint8Array() }, code = 0;
  for (const s of steps) {
    if (cancelled()) { code = 1; break; }
    const r = await xc16.run(s.tool, s.args, files);
    for (const l of r.log.split('\n')) if (l.trim()) log(l);
    files = r.work;
    if (r.code !== 0) { code = 1; break; }
  }
  return { code, out: Object.fromEntries(Object.entries(files).filter(([p]) => p.startsWith('out/') && p !== 'out/.keep')) };
}

/**
 * The node's program (core/xc16-compile.js nodeProgram's: its device, sources, units, .hex; `listed`: the code of the drawn
 * modules it lists, core/listed-code.js's units) built in the page by `run({ files, id, mcpu, units })` (the worker's:
 * { code, log, out }), its files read by `read(path)`: { ok, hex, elf (its bytes), size (its program words), lines (the
 * console's: what it does, its ERROR and WARNING lines, the firmware made, its memory), errors, warnings (their counts),
 * error (why it failed), memory }, as core/msp430-node-build.js's.
 */
export async function buildPic24Node(run, node, prog, read, listed = []) {
  const b = mcuBoard(node.board), id = node.id;
  const files = {};
  for (const f of prog.sources) files[`src/${relInNode(f, id)}`] = await read(f);
  for (const u of listed) files[`src/${u.file}`] = u.text;
  const units = [...prog.units.map((f) => `src/${relInNode(f, id)}`), ...listed.filter((u) => /\.c$/.test(u.file)).map((u) => `src/${u.file}`)];
  const lines = [`System node ${id}: its program (${prog.units.length} C and assembly file(s) of ${id}/) for the ${b.mcu} (${b.name}), by ${XC16_OPEN_NAME}, ${XC16_OPT} (XC16's free licence: -O0 to -O2).`];
  const r = await run({ files, id, mcpu: prog.device.mcpu, units });
  const { errors, warnings } = xc16Messages(r.log, (p) => pic24FileOf(p, '', id));
  lines.push(...errors, ...warnings);
  const hexText = r.out?.[`out/${id}.hex`];
  if (r.code !== 0 || !hexText) {
    if (!errors.length) lines.push(`ERROR: ${id}: XC16 failed: ${r.log.split('\n').filter((l) => l.trim()).slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    const n = Math.max(1, errors.length);
    return { ok: false, hex: null, elf: null, size: 0, lines, errors: n, warnings: warnings.length, error: `${id}: its program did not compile (${n} error(s), ${warnings.length} warning(s))` };
  }
  const hex = typeof hexText === 'string' ? hexText : new TextDecoder().decode(hexText);
  const parsed = parseHex(hex);
  // (#6027: the JTAG port left on while the program uses port A, its configuration words the .hex's)
  const config = readConfig((a) => (a <= FLASH_END ? parsed.program[a >> 1] : parsed.config.get(a) ?? 0xffffff));
  const jtag = jtagWarning(id, config, await Promise.all(prog.units.map(async (f) => ({ path: f, text: await read(f) }))));
  if (jtag) { lines.push(jtag); warnings.push(jtag); }
  lines.push(`System node ${id}: its firmware ${prog.hex}, ${parsed.words} program word(s).`);
  const map = r.out[`out/${id}.map`];
  const memory = firmwareMemory(node, { flash: parsed.words, ram: xc16Ram(typeof map === 'string' ? map : new TextDecoder().decode(map ?? new Uint8Array())) });
  lines.push(...memoryLines(memory));
  return { ok: true, hex, elf: r.out[`out/${id}.elf`] ?? null, size: parsed.words, lines, errors: 0, warnings: warnings.length + memory.warnings.length, memory };
}

/**
 * Try it's program (#7897, core/try-c-pic24.js): the node's program (nodeProgram's `prog`, its files read by `read(path)`)
 * built with the caller `harness` (its text, at TRY_HARNESS) by `run` (the page's worker, as buildPic24Node's), as the
 * local server builds it (server/xc16-try.js): { ok, elf, hex, log (XC16's errors and warnings, by the project's file) }.
 */
export async function buildPic24Try(run, node, prog, read, harness) {
  const id = node.id, files = { [TRY_HARNESS]: harness };
  for (const f of prog.sources) files[`src/${relInNode(f, id)}`] = await read(f);
  const r = await run({ files, id, mcpu: prog.device.mcpu, units: prog.units.map((f) => `src/${relInNode(f, id)}`), harness: TRY_HARNESS });
  const { errors, warnings } = xc16Messages(r.log, (p) => pic24FileOf(p, '', id));
  const log = [...errors, ...warnings].join('\n');
  if (r.code !== 0) return { ok: false, log: log || `ERROR: XC16 failed: ${r.log.split('\n').filter((l) => l.trim()).slice(-2).join(' ').slice(0, 300)}` };
  const elf = r.out?.[`out/${id}.elf`], hex = r.out?.[`out/${id}.hex`];
  if (!elf || hex == null) return { ok: false, log: `ERROR: XC16 made no out/${id}.elf and .hex` };
  return { ok: true, elf: elf instanceof Uint8Array ? elf : new Uint8Array(elf), hex: typeof hex === 'string' ? hex : new TextDecoder().decode(hex), log };
}
