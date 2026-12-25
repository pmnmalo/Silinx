// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The processing system of a Zynq board (#4686, part 2; roadmaps #4679, #5412). A Zynq board (the Zybo Z7, the Arty Z7, the PYNQs)
// is an FPGA node, its programmable logic built as any FPGA board's (Pedro's model: no node kind of its own, as the Pico
// is a board of the microcontrollers'), with a processing system beside it: its board's `ps` (core/boards-vivado.js),
// set up by Silinx's own ps7_init (core/zynq-ps7.js), and its program, a C file of the node's folder's `ps/` (`ps`, the
// node's field: `<id>/ps/main.c`; a single device project's node's too, its device's folder's, #7200), compiled and run over JTAG by #4687. Its
// starter program, its checks and its description here; the PL's build leaves `ps/` out (core/bench-fpga-project.js,
// core/bench-plan.js). Isomorphic module (browser + Node).
import { BOARDS, resolveBoard } from './devices.js';
import { relInNode, relPathError } from './bench-layout.js';
import { ps7Init } from './zynq-ps7.js';
import { nodePs, psClocksError } from './zynq-ps-clocks.js';

const PS_DIR = 'ps';
/** The boards with a processing system, as the messages name them: "the Zybo Z7, the Arty Z7, the PYNQ-Z1, the PYNQ-Z2" (#4692). */
export const zynqBoardsSaid = () => BOARDS.filter((b) => b.ps).map((b) => `the ${b.name.replace(`${b.vendor} `, '')}`).join(', ');
/** The PS's program's path: the node's `<id>/ps/main.c` (a single device's node's, its device's folder's, #7200); a project of
 *  before's (no id) `ps/main.c`. */
export const psProgramPath = (id) => `${id ? `${id}/` : ''}${PS_DIR}/main.c`;
/** Whether a path of a node's folder (`rel`, its path there) is its PS's: in `ps/`. */
export const isPsPath = (rel) => new RegExp(`^${PS_DIR}/`, 'i').test(String(rel ?? ''));

/** The files Import Source copies into a PS's ps/ (#6100): what Compile PS Program builds (core/zynq-ps-compile.js: C,
 *  headers, assembly, .s and .S preprocessed, a linker script). */
export const PS_IMPORTS = ['.c', '.h', '.s', '.S', '.ld'];
/** Why Import Source copies no file named `name` into a PS's ps/, or null (an end with a capital letter, its case too). */
export function psImportRefusal(name) {
  const s = String(name ?? '');
  return PS_IMPORTS.some(e => (e === e.toLowerCase() ? s.toLowerCase() : s).endsWith(e)) ? null : `${s}: not a file of a Zynq's PS program (${PS_IMPORTS.join(', ')})`;
}

/** A board's processing system (its `ps`), or null: a board with none, or no board. */
export function psOfBoard(board, variant) {
  if (!board) return null;
  try { return resolveBoard(board, { variant })?.board?.ps ?? null; } catch { return null; }
}

/** Where a node's PS program is (#7200's step 3): its folder, the node's id; null, the project's root, for a project of before
 *  not moved into its device's folder yet (no file of `files`, the project's paths, in its folder, a ps/ at its root). */
export const psNodeRoot = (n, files = null) => (files && !files.some((f) => relInNode(f, n.id) != null) && files.some((f) => isPsPath(f)) ? null : n.id);

/** Why the PS's program `path` cannot be node `id`'s (in its folder's ps/, a .c), or null. A single device's (no `id`):
 *  in ps/ at the project's root or in its device's folder (zybo_z7/ps/main.c). */
export function psProgramError(path, id) {
  // (a single device project's (no id): its ps/ at its root, or its device's folder's, basys2/ps/, #7013, #7309)
  const s = String(path ?? ''), rel = id ? relInNode(s, id) : (relPathError(s) ? null : s.replace(/^[^/]+\/(?=ps\/)/i, ''));
  if (rel == null || !isPsPath(rel)) return `its PS's program ${s} is not in ${id ? `${id}/` : ''}${PS_DIR}/`;
  if (!/\.c$/i.test(s)) return `its PS's program ${s} is not a .c (C)`;
  return null;
}

/** The PS problems of FPGA node `n` (its `ps`), each a sentence: its board with no PS, its program's place, a program the
 *  project has not (`files`: the project's paths; null: not checked), its board's PS that cannot be set up. */
export function psProblems(n, files = null) {
  const out = [];
  // (its PS's clocks of its own, #5896: made by its board's PLLs or said)
  const clocks = n?.psClocks && psClocksError(n.psClocks, psOfBoard(n.board, n.variant));
  if (clocks) out.push(`${n.id}: ${clocks}`);
  // (its program's memory, #4692: a DDR its board has, or said)
  const mem = n?.psMem && psOfBoard(n.board, n.variant) && psMemError(n.psMem, psOfBoard(n.board, n.variant));
  if (mem) out.push(`${n.id}: ${mem}`);
  if (!n?.ps) return out;
  const ps = nodePs(n);
  if (n.board && !ps) out.push(`${n.id}: the board ${n.board} has no processing system (its PS's program ${n.ps})`);
  const where = psProgramError(n.ps, psNodeRoot(n, files));
  if (where) out.push(`${n.id}: ${where}`);
  else if (files && !files.includes(n.ps)) out.push(`${n.id}: no PS's program ${n.ps} in the project`);
  const init = ps && ps7Init(ps);
  if (init?.error) out.push(`${n.id}: its PS cannot be set up: ${init.error}`);
  return out;
}

/** What can run a PS's program in Simulate and Try it (#4690), by the device's `psEngine`: [its value, its name]; none set:
 *  its C by the interpreter. */
export const PS_ENGINES = Object.freeze([['arm', 'Compiled ARM code']]);
/** Why `v` is no `psEngine`, or null. */
export const psEngineError = (v) => (PS_ENGINES.some(([id]) => id === v) ? null : `its PS's engine is 'arm' (its compiled program's instructions), or '' (its C, interpreted), not '${v}'`);

/** Where a PS's program is linked, loaded and run (#4692), by the device's `psMem`: [its value, its name]; none set: the
 *  on-chip memory. */
export const PS_MEMORIES = Object.freeze([['ddr', 'DDR']]);
/** Why `v` is no `psMem` of board PS `ps`, or null. */
export const psMemError = (v, ps) => (!PS_MEMORIES.some(([id]) => id === v) ? `its PS program's memory is 'ddr' (its board's DDR), or '' (the on-chip memory), not '${v}'`
  : !ps ? 'its board has no processing system' : !ps.ddr ? 'its board\'s DDR is not described in Silinx: its PS program runs in the on-chip memory' : null);

const mhz = (hz) => `${Math.round(hz / 1e5) / 10} MHz`;
/** The PS of FPGA node `n` in a few words (describeSystem's): its program, its CPU's clock, its UART on the MIO; or null. */
export function psSummary(n) {
  if (!n?.ps) return null;
  const ps = nodePs(n), init = ps && ps7Init(ps);
  const by = `${ps?.mem === 'ddr' ? ', in the DDR' : ''}${n.psEngine === 'arm' ? ', simulated as compiled ARM code' : ''}`;
  if (!ps || init.error) return `its PS's program ${n.ps}${by}`;
  return `its PS's program ${n.ps}: the Cortex-A9 at ${mhz(init.clocks.cpu)}, UART${ps.uart.id} on MIO ${ps.uart.tx} (TX) and ${ps.uart.rx} (RX), FCLK0 ${mhz(init.clocks.fclk0)}${by}`;
}

// a UART's registers (UG585, appendix B: UART), UART0's and UART1's base
export const UART_BASE = [0xE0000000, 0xE0001000];
const hex = (n) => `0x${n.toString(16).toUpperCase()}`;
/** The PS's starter program for board `ps` (a board's `ps`): its UART at 115200 baud (8N1) says hello, then its first
 *  PS LED (a GPIO on the MIO, the Zybo Z7's LD4) blinks, or the program waits. C, bare metal, no library. */
export function psStarter(ps, boardName = 'the board') {
  const u = ps.uart, base = UART_BASE[u.id];
  // (115200 baud from the UART's clock: CD × (BDIV + 1) = clock / baud, BDIV 6)
  const bdiv = 6, cd = Math.round(u.refHz / (115200 * (bdiv + 1)));
  const led = (ps.gpio || []).find((g) => g.dir === 'out');
  const ledLines = led ? [
    '',
    `/* ${led.name}: MIO ${led.mio}, a GPIO of bank 0 (the GPIO's DIRM_0, OEN_0 and DATA_0) */`,
    '#define GPIO_DATA_0 REG(0xE000A040)',
    '#define GPIO_DIRM_0 REG(0xE000A204)',
    '#define GPIO_OEN_0  REG(0xE000A208)',
    `#define LED_BIT     (1u << ${led.mio})`,
  ] : [];
  return [
    `/* The processing system's program of ${boardName} (Silinx, #4686): bare metal on the Cortex-A9, in its on-chip`,
    ' * memory, after Silinx\'s ps7_init (its clocks, its MIO). It says hello on the USB-UART at 115200 baud, then',
    ` * ${led ? `blinks ${led.name}` : 'waits'}. */`,
    '#include <stdint.h>',
    '',
    '#define REG(a) (*(volatile uint32_t *)(a))',
    '',
    `/* UART${u.id}: MIO ${u.tx} (TX), ${u.rx} (RX); its clock ${u.refHz / 1e6} MHz */`,
    `#define UART_CR    REG(${hex(base)})`,
    `#define UART_MR    REG(${hex(base + 0x04)})`,
    `#define UART_BRGR  REG(${hex(base + 0x18)})`,
    `#define UART_SR    REG(${hex(base + 0x2C)})`,
    `#define UART_FIFO  REG(${hex(base + 0x30)})`,
    `#define UART_BDIV  REG(${hex(base + 0x34)})`,
    '#define SR_TXFULL  (1u << 4)',
    ...ledLines,
    '',
    'static void uart_init(void) {',
    '  UART_CR = 0x28;              /* TX and RX off */',
    '  UART_MR = 0x20;              /* 8 bits, no parity, 1 stop bit */',
    `  UART_BRGR = ${cd};             /* ${u.refHz / 1e6} MHz / (${cd} x ${bdiv + 1}): 115200 baud */`,
    `  UART_BDIV = ${bdiv};`,
    '  UART_CR = 0x03;              /* TX and RX reset */',
    '  UART_CR = 0x14;              /* TX and RX on */',
    '}',
    '',
    'static void uart_put(char c) {',
    '  while (UART_SR & SR_TXFULL) { }',
    '  UART_FIFO = (uint32_t)c;',
    '}',
    '',
    'static void uart_puts(const char *s) {',
    '  for (; *s; s++) { if (*s == \'\\n\') uart_put(\'\\r\'); uart_put(*s); }',
    '}',
    '',
    'int main(void) {',
    '  uart_init();',
    `  uart_puts("Hello from the Cortex-A9 of ${boardName}\\n");`,
    ...(led ? [
      '  GPIO_DIRM_0 |= LED_BIT;      /* an output */',
      '  GPIO_OEN_0 |= LED_BIT;',
      '  for (;;) {',
      '    GPIO_DATA_0 ^= LED_BIT;',
      '    for (volatile uint32_t i = 0; i < 20000000u; i++) { }',
      '  }',
    ] : ['  for (;;) { }']),
    '}',
    '',
  ].join('\n');
}

/** The starter program of a single device project on a Zynq board (`pj`, its silinx.json), or throws: a board with no PS. */
export function boardPsStarter(pj) {
  const ps = psOfBoard(pj?.board);
  if (!ps) throw new Error(boardPsRefusal(pj));
  return psStarter(ps, resolveBoard(pj.board).board.name);
}

/** Why a single device project (`pj`) cannot have a PS program `path` (New Source's PS Program): a project with no Zynq board (a
 *  System's FPGA node has its own: its Properties, edit_system's `ps`), a path out of ps/ or no .c; else null. */
export function boardPsRefusal(pj, path = null) {
  if (!psOfBoard(pj?.board)) return `a PS program is a Zynq board's (${zynqBoardsSaid()}): this project's board is ${pj?.board || 'none'}${pj?.board ? '' : ' (a Zynq device of the bench: its PS program in its Properties)'}`;
  return path == null ? null : psProgramError(path, null);
}

/** The project `pj` with its PS program `path` (New Source's PS Program): the first one its `ps`, a later one not. */
export const withBoardPs = (pj, path) => (pj?.ps ? pj : { ...pj, ps: path });

/** The starter programs a System's FPGA nodes on a Zynq board need: [{ path, text }], for each node whose `ps` names a
 *  program in its ps/ that the project has not (`files`: its paths). */
export function psWrites(system, files = []) {
  const out = [];
  for (const n of system?.nodes || []) {
    if (n.kind !== 'fpga' || !n.ps || files.includes(n.ps) || psProgramError(n.ps, psNodeRoot(n, files))) continue;
    const ps = psOfBoard(n.board, n.variant);
    if (ps) out.push({ path: n.ps, text: psStarter(ps, resolveBoard(n.board, { variant: n.variant }).board.name) });
  }
  return out;
}
