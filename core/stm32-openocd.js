// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An STM32 board's node programmed by the user's OpenOCD (#6647, phase 5b): the local server's Program and the MCP's
// program_board, as the browser programs it over WebUSB (core/stlink.js, core/stm32-program.js). Its Tcl script: the
// ST-Link (OpenOCD's interface/stlink.cfg, its HLA over SWD; the board's own picked by its serial number when the USB
// listing gives one), the part's target (target/stm32f4x.cfg, target/stm32f1x.cfg; a Blue Pill's DP IDCODE not checked,
// CPUTAPID 0: its clones' CS32F103 answers 0x2BA01477, not the STM32F103's 0x1BA01477), then OpenOCD's `program`: the
// node's .hex or .elf written, verified, the part reset to run it, OpenOCD left. OpenOCD's lines read back as the run's:
// its errors (no ST-Link, no target, a flash that would not write or verify) as ERROR lines, its progress as its own.
// Isomorphic module.
import { mcuBoard } from './bench-doc.js';

/** The OpenOCD target configuration of each part. */
const TARGETS = { stm32f401re: 'target/stm32f4x.cfg', stm32f411ce: 'target/stm32f4x.cfg', stm32f446re: 'target/stm32f4x.cfg', stm32f103c8: 'target/stm32f1x.cfg' };

// a path as Tcl reads it inside braces (a brace or a backslash in it refused: none of a project's paths has one)
const tclPath = (p) => {
  if (/[{}\\]/.test(p)) throw new Error(`${p}: a path OpenOCD's script cannot hold`);
  return `{${p}}`;
};

/**
 * The Tcl script that programs the firmware `image` (its absolute path: a .hex or an .elf) on the board `board`
 * (MCU_BOARDS' id) through its ST-Link, `serial` its ST-Link's USB serial number (or null: the first one found).
 */
export function stm32OpenocdScript({ board, image, serial = null }) {
  const b = mcuBoard(board), target = TARGETS[b?.chip];
  if (!target) throw new Error(`no OpenOCD target for the board ${board}`);
  if (!/\.(hex|elf)$/i.test(image)) throw new Error(`${image}: OpenOCD programs a .hex or an .elf`);
  return [
    `# Silinx: a ${b.name}'s ${b.mcu} programmed through its ST-Link (#6647)`,
    'source [find interface/stlink.cfg]',
    'transport select hla_swd',
    ...(serial ? [`adapter serial ${String(serial).replace(/[^\w-]/g, '')}`] : []),
    // (a Blue Pill's clone parts answer another IDCODE: not checked)
    ...(b.chip === 'stm32f103c8' ? ['set CPUTAPID 0'] : []),
    `source [find ${target}]`,
    `program ${tclPath(image)} verify reset exit`,
    '',
  ].join('\n');
}

/** OpenOCD's output (`text`) as the run's lines: { lines (its Info and Warn, the program's progress), errors (each
 *  `Error:` said, the cause first), ok (`** Verified OK **` seen) }. */
export function stm32OpenocdLines(text) {
  const lines = [], errors = [];
  let ok = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    if (/^\*\* Verified OK \*\*$/.test(l)) ok = true;
    const e = /^Error: (.*)$/.exec(l);
    if (e) { errors.push(explain(e[1])); continue; }
    if (/^\*\* .* \*\*$/.test(l) || /^(Info|Warn) : /.test(l) || /^(wrote|verified) \d+ bytes/.test(l)) lines.push(l);
  }
  return { lines, errors: [...new Set(errors)], ok };
}

// OpenOCD's error, with what to do when it says why
function explain(e) {
  if (/open failed|unable to open|no device found|couldn't open/i.test(e)) return `${e} (no ST-Link found: is the board, or its ST-Link, connected and not used by another program?)`;
  if (/init mode failed|target voltage|unable to connect to the target/i.test(e)) return `${e} (no target answered: is the board powered and its SWD wired?)`;
  return e;
}
