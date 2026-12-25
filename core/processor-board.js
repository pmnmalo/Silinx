// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device project for a processor board alone (roadmap #5753, its phase 3 #5756): an Arduino (Uno, Nano, Pro Mini, Mega 2560, Leonardo, SparkFun's Pro Micro), the Explorer
// 16/32 (PIC24), a Raspberry Pi Pico (W), an ESP32 or a BBC micro:bit (#6646), its firmware built, emulated and programmed as a System's node is
// (core/bench-*.js), with nothing else in the project. Its System that one microcontroller node, read from its bench
// (bench.circ.json, holding the board's part alone till Add Bench, #6539; no System document since #7735: the machinery's,
// Implement's Build and Program, Emulate Node, the MCP's simulate, read it there) with its board named in silinx.json's
// `board`, which no other multi-device project has (theirs is null): that makes it a single device project (its bench
// holding it alone, core/project-devices.js oneDevice), its Design pane's top row the board (web/js/design-bench.js), no System row.
// It starts with a starter program, a template that is the user's from then on (#7735, #7189 §5 as amended), that blinks the board's LED (the micro:bit's beats a heart on its display; the PIC24's a C program, built by Silinx's XC16, #7896;
// an STM32 board's a main.c, its .hex built by its Build, #6647; an MSP430 LaunchPad's too, #6648).
// Isomorphic module (browser + Node).
import { MCU_BOARDS, boardKind, mcuBoard, mcuType, newSystem, writeSystem, BENCH_PATH } from './bench-doc.js';
import { DEVICE_CLASSES, outsideCompiler } from './device-classes.js';
import { addNode } from './bench-edit.js';
import { withBenchDevices } from './bench-shape.js';
import { systemOnBench } from './project-devices.js';
import { BOARD_SUFFIX } from './examples.js';
import { migrateToBench } from './bench-migrate.js';
import { partLanguage } from './device-languages.js';
import { partDef } from './circuit-parts.js';
import { starterDoes, starterFiles } from './processor-starters.js';
export { AVR_BLINK_HEX, msp430Starter, picoCStarter, starterFiles, stm32Starter } from './processor-starters.js';

/** The processor boards a single device project can have: the microcontrollers' (core/bench-doc.js MCU_BOARDS). */
export const PROCESSOR_BOARDS = MCU_BOARDS;
/** The types of board a single device project chooses first (New Project's Board Type): the FPGA boards, then each processor's
 *  (its `type`, else its `arch`, core/bench-doc.js MCU_BOARDS' mcuType: the Pico 2's the Pico's, #6644), its label the
 *  family a student knows it by (core/device-classes.js `type`). */
export const BOARD_TYPES = [{ id: 'fpga', label: DEVICE_CLASSES.fpga.name }, ...Object.entries(DEVICE_CLASSES.mcu.subs).filter(([, r]) => r.type).map(([id, r]) => ({ id, label: r.type }))];
/** The type of the board `id` (BOARD_TYPES' id): a processor board's, else FPGA. */
export const boardType = id => mcuType(mcuBoard(id)) ?? 'fpga';
/** The processor boards of the type `type`. */
export const boardsOfType = type => MCU_BOARDS.filter(b => mcuType(b) === type);
/** Whether a processor board's examples, wired to the board `from`'s pins, run on the board `to` of its type (#6645): its
 *  own; another's, neither board with examples of its own (BOARD_SUFFIX: an Uno R4's C is its RA4M1's, #10124), when every pin of `from` is one of `to`'s (an
 *  Uno's on the Nano, a Pico's on the Pico W and the Pico 2, #6644; not the ESP32 DevKitC's on the C3's or the S3's DevKit,
 *  nor theirs on it). A Pico's GP25, its LED's alone, is on no header: no example is wired to it, and a W has none (#9711). */
export const examplesFit = (from, to) => {
  const a = mcuBoard(from), b = mcuBoard(to);
  return !!a && !!b && mcuType(a) === mcuType(b) && (from === to || (!BOARD_SUFFIX[from] && !BOARD_SUFFIX[to] && a.pins.every(p => p === 'GP25' || b.pins.includes(p))));
};
/** Whether `id` is a processor board's. */
export const isProcessorBoard = id => !!mcuBoard(id);
/** A single device project's System's processor node: its node on a processor board (its board's capability, not its kind's
 *  name, #6051, #6086), or undefined. */
export const processorNodeOf = sys => sys?.nodes?.find(n => isProcessorBoard(n.board));
/** The processor board of a single device project for one (its silinx.json), or null. */
export const processorBoardOf = pj => (systemOnBench(pj) && mcuBoard(pj?.board) ? pj.board : null);
/** Whether a project (its silinx.json) is a multi-device one: of a System's profile, not a processor board's single device
 *  project (whose embedded profile is a System's too, #7631: Open Project, list_projects and project_info said so). */
export const isMultiDevice = pj => systemOnBench(pj) && !processorBoardOf(pj);

// its node's id: the board's short name
const NODE_ID = { 'arduino-uno': 'uno', 'arduino-nano': 'nano', 'arduino-mega': 'mega', 'arduino-leonardo': 'leonardo', 'arduino-pro-mini': 'mini', 'arduino-pro-mini-3v3': 'mini', 'pro-micro': 'micro', 'pro-micro-3v3': 'micro', 'explorer-1632': 'pic', 'explorer-1632-dspic33': 'dspic', 'explorer-1632-pic32': 'pic32', picdem2plus: 'pic16', picdem4: 'picdem4', pico: 'pico', 'pico-w': 'picow', pico2: 'pico2', 'pico2-w': 'pico2w', 'esp32-devkitc': 'esp32', 'esp32-devkit-v1': 'devkitv1', 'esp32-c3-devkitm': 'esp32c3', 'esp32-s3-devkitc': 'esp32s3', 'xiao-esp32c3': 'xiaoc3', 'xiao-esp32s3': 'xiaos3', 'esp32c3-supermini': 'supermini', 'nano-esp32': 'nanoesp32', 'd1-mini': 'd1mini', 'nodemcu-v1': 'nodemcu', 'nano-33-ble': 'nano33ble', 'microbit-v2': 'microbit', 'nucleo-f401re': 'nucleo', 'nucleo-f446re': 'nucleof446', bluepill: 'bluepill', blackpill: 'blackpill', 'uno-r4-minima': 'unor4', 'uno-r4-wifi': 'unor4wifi', 'msp-exp430g2et': 'g2et', 'msp-exp430fr2433': 'fr2433' };
/** The node's id of the processor board `id`. */
export const processorNodeId = id => NODE_ID[id] ?? 'mcu';

/**
 * A new project `pj` (its silinx.json, as a new empty project's) made a single device project for the processor board `board`:
 * { project (its silinx.json), node (its node's id), writes ([{ path, text }]: its bench, holding its board alone, then
 * its starter files), firmware (its path, or null) } or { error }. Bench only (#7735): no System document, its board's
 * part its node; its starter a template, the user's from then on (#7189 §5 as amended). `runtime`: a Pico's Python
 * firmware (micropython or circuitpython); none: `languages`' (the preferences' devices' default languages, #7192:
 * core/device-languages.js), as a C board's C or C++.
 */
export function processorProject(pj, board, { runtime = null, languages = null } = {}) {
  const b = mcuBoard(board);
  if (!b) return { error: `no processor board '${board}' (the processor boards: ${MCU_BOARDS.map(x => x.id).join(', ')})` };
  const id = processorNodeId(board);
  // (its language the preferences' default for its kind, as a board placed on a bench, #7192: a C board's C or C++, a
  // Python board's firmware or its C, #9231; one chosen, `runtime`, wins)
  const def = partLanguage(languages, { type: board }, partDef(board) ?? { board });
  // (a default its board does not take left out: C++ on a board of C alone, an STM32's, an MSP430's)
  const rt = runtime ?? def.runtime ?? null, lang = def.lang && !(runtime && b.runtimes) && (!b.langs || b.langs.includes(def.lang)) ? def.lang : null;
  const r = addNode(newSystem(pj.name), { kind: 'mcu', id, board, runtime: rt, ...(lang ? { lang } : {}) });
  if (r.error) return { error: r.error };
  const start = starterFiles(board, id, rt, lang);
  const system = { ...r.system, nodes: r.system.nodes.map(n => ({ ...n, firmware: start.firmware })) };
  // (its System written as its bench at once, #7735, as a project of before is when it opens: no .sys.json)
  const doc = `${pj.name}.sys.json`, made = migrateToBench([doc], { [doc]: writeSystem(system) });
  if (made?.error || !made?.writes?.length) return { error: `the ${b.name}: ${made?.error ?? 'no bench made'}` };
  // (its bench's devices with it, as a project read: a processor board's, #7925 A3)
  const project = withBenchDevices({ ...pj, board, constraints: null, top: '' }, made.writes.find((w) => w.path === BENCH_PATH)?.text);
  return { project, node: id, firmware: start.firmware, writes: [...made.writes, ...start.files] };
}

// (the starter's program, its .hex built from it: Implement's Build, or a run's first, #7787)
// (a Pico's and an ESP32-C3's by its firmware, #9231, #9232: its C's a .hex, its MicroPython's a .py)
const programOf = (board, firmware) => {
  const start = starterFiles(board, processorNodeId(board), null, /\.hex$/i.test(firmware ?? '') ? 'c' : null);
  return /\.hex$/.test(start.firmware ?? '') ? start.files[0]?.path ?? null : null;
};

/** What a new processor board's project is, said (New Project's console line, the MCP's new_project's text). */
export const processorProjectText = (name, board, firmware) => (outsideCompiler(boardKind(mcuBoard(board))) ? outsideProjectText(name, board) : `Project '${name}' made for the ${mcuBoard(board).name}: ${programOf(board, firmware) ? `its program ${programOf(board, firmware)}, which blinks its LED: Implement's Build makes its firmware ${firmware}` : `its firmware ${firmware}, which ${starterDoes(board)}`}.`);
// (its C not built by Silinx, #5506)
const outsideProjectText = (name, board) => `Project '${name}' made for the ${mcuBoard(board).name}: its program ${processorNodeId(board)}/main.c, which blinks its LED: build it with ${outsideCompiler(boardKind(mcuBoard(board)))} (in MPLAB X) and give the .hex as its Firmware.`;

/** What a new project from a processor board's example is, said (New Project's console line, the MCP's
 *  new_project_from_example's text, #5874). */
export const processorExampleText = (name, example, board, firmware) => `Project '${name}' made from the example ${example} for the ${mcuBoard(board).name}: its firmware ${firmware}.`;
