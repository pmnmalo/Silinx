// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq board's PS program loaded and started by the user's OpenOCD (#4687, part 3b: the local server's and the MCP's
// way; the browser's is Silinx's own engine over WebUSB, core/zynq-ps-load.js). The Tcl is written from the same plan
// (core/zynq-ps-load.js psLoadPlan) and refused by the same check before anything is written (planRefusal): its only
// writes are ps7_init's registers of the SLCR, the PL's DONE's flag cleared (#10825) and the plan's segments in the OCM, as binary files beside it; a program's in
// the DDR (#4692), the DDR's set-up and its test's words too, before the segments.
//
// The board's USB-JTAG is an FT2232H, its channel A with its cable's pins as openFPGALoader sets them (core/ftdi-jtag.js
// CABLES, the board's programmer's `webusb`): Digilent's on the Zybo Z7 and the Arty Z7 (low byte 0xE8 / 0xEB, high byte
// 0x00 / 0x60, OpenOCD's interface/ftdi/digilent-hs1.cfg), the generic ft2232's on the PYNQ-Z1 (#4692). The chip is OpenOCD's own target/zynq_7000.cfg (the DAP and the PL's TAP; CPU 0
// zynq.cpu0). The steps are the engine's: CPU 0 halted, its MMU and caches off and its instruction cache and branch
// predictor invalidated, ps7_init (mww, mmw, a poll of PLL_STATUS's locks), its `post` when the PL is
// configured (#10758), the segments loaded and verified, the CPSR
// the Supervisor mode with its interrupts off, CPU 0 resumed at the entry, OpenOCD shut down. Isomorphic module.
import { DDR_POLLS, PL_DONE, planRefusal, pollWhy } from './zynq-ps-load.js';
import { CABLES } from './ftdi-jtag.js';

/** OpenOCD's JTAG clock (kHz): well under the Zynq DAP's and the FT2232H's limits. */
export const OPENOCD_KHZ = 6000;
const hex = (n) => `0x${(n >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

// what the script says of the PL, read back by plOf
const PL_SAYS = 'silinx: the PL is ';

/** A block's words as bytes (little-endian), its binary file's. */
export function blockBytes(words) {
  const b = new Uint8Array(words.length * 4);
  words.forEach((w, i) => { b[i * 4] = w & 0xff; b[i * 4 + 1] = (w >>> 8) & 0xff; b[i * 4 + 2] = (w >>> 16) & 0xff; b[i * 4 + 3] = (w >>> 24) & 0xff; });
  return b;
}

/**
 * OpenOCD's script of a load: { tcl, files: [{ name, bytes }] (the segments' binary files, beside it) } or { error }
 * (planRefusal's reason, before anything is written). `pollTries`: a PLL lock's reads at most; `cable`: the
 * board's USB-JTAG, one of CABLES.
 */
export function psOpenocdScript(plan, { pollTries = 100, khz = OPENOCD_KHZ, cable = 'digilent' } = {}) {
  const why = planRefusal(plan);
  if (why) return { error: `the PS program is not loaded: ${why}` };
  const files = plan.blocks.map((b, i) => ({ name: `ps-${i}.bin`, addr: b.addr, bytes: blockBytes(b.words) }));
  const op = (tries, step) => (o) => (o.op === 'write' ? `mww ${hex(o.addr)} ${hex(o.value)}`
    : o.op === 'mask' ? `mmw ${hex(o.addr)} ${hex(o.value & o.mask)} ${hex(o.mask)}`
      : `silinx_poll ${hex(o.addr)} ${hex(o.mask)} ${hex(o.value)} ${tries} {${step}: ${o.reg} never read ${hex(o.value)} in its bits ${hex(o.mask)} (${pollWhy(o.reg)})}`);
  // (ftdi layout_init: the pins' levels, then their directions, the high byte first)
  const { low, high } = CABLES[cable], pair = (i) => `0x${((high[i] << 8) | low[i]).toString(16).padStart(4, '0')}`;
  const tcl = [
    '# Silinx: a Zynq\'s PS program loaded over JTAG and started (#4687), from its checked plan',
    `# the board's ${cable === 'digilent' ? 'Digilent ' : ''}USB-JTAG (an FT2232H, channel A)`,
    'adapter driver ftdi',
    'ftdi vid_pid 0x0403 0x6010',
    'ftdi channel 0',
    `ftdi layout_init ${pair(0)} ${pair(1)}`,
    'reset_config none',
    'transport select jtag',
    `adapter speed ${khz}`,
    'source [find target/zynq_7000.cfg]',
    'init',
    'targets zynq.cpu0',
    'halt',
    '# CPU 0\'s MMU and caches off (SCTLR\'s M, C, I), its instruction cache and branch predictor invalidated',
    'arm mcr 15 0 1 0 0 [expr {[arm mrc 15 0 1 0 0] & ~0x1005}]',
    'arm mcr 15 0 7 5 0 0',
    'arm mcr 15 0 7 5 6 0',
    'proc silinx_poll {addr mask value tries why} {',
    '  for {set i 0} {$i < $tries} {incr i} { if {([lindex [read_memory $addr 32 1] 0] & $mask) == $value} { return } }',
    '  error $why',
    '}',
    `# ps7_init: ${plan.init.length} register operations of the SLCR (the MIO, the PLLs, the clocks)`,
    ...plan.init.map(op(pollTries, 'ps7_init')),
    ...ddrLines(plan.ddr, op(pollTries * DDR_POLLS, 'the DDR\'s set-up')),
    '# the PL\'s DONE: its flag cleared, which stays set only while the PL is configured (#10825), then read',
    op()(plan.done),
    '# the PL configured: the level shifters enabled, its resets released (#10758); else left as they are',
    `if {[lindex [read_memory ${hex(PL_DONE.addr)} 32 1] 0] & ${hex(PL_DONE.mask)}} {`,
    ...(plan.post ?? []).map(op(pollTries, 'ps7_init\'s post-configuration')).map((l) => `  ${l}`),
    `  echo "${PL_SAYS}configured"`,
    '} else {',
    `  echo "${PL_SAYS}not configured"`,
    '}',
    `# the program: its segments into ${plan.memory?.name ?? 'the on-chip memory'}, read back`,
    ...files.flatMap((f) => [`load_image ${f.name} ${hex(f.addr)} bin`, `verify_image ${f.name} ${hex(f.addr)} bin`]),
    '# the Supervisor mode, ARM state, interrupts off; CPU 0 started at the entry',
    'reg cpsr 0x1d3',
    `resume ${hex(plan.entry)}`,
    'shutdown',
    '',
  ].join('\n');
  return { tcl, files: files.map(({ name, bytes }) => ({ name, bytes })) };
}

// the DDR's set-up, then the words of its test, all written before the first is read back
function ddrLines(ddr, op) {
  if (!ddr) return [];
  return [
    `# the DDR (#4692): ${ddr.init.length} register operations of the SLCR and of its controller, then ${ddr.test.length} words written over it and read back`,
    ...ddr.init.map(op),
    'proc silinx_check {addr value} {',
    '  set got [lindex [read_memory $addr 32 1] 0]',
    '  if {$got != $value} { error [format "the DDR at 0x%08X reads 0x%08X, not 0x%08X: the program not loaded" $addr $got $value] }',
    '}',
    ...ddr.test.map(([a, v]) => `mww ${hex(a)} ${hex(v)}`),
    ...ddr.test.map(([a, v]) => `silinx_check ${hex(a)} ${hex(v)}`),
  ];
}

/** Whether the PL was configured, as the script said it in OpenOCD's output: true, false, or null (it did not get there). */
export function plOf(text) {
  const m = /^silinx: the PL is (not )?configured\s*$/m.exec(String(text));
  return m ? !m[1] : null;
}

// OpenOCD's own lines: `Error: …`, `Warn : …`
const LINE = /^(Error|Warn)\s*:\s*(.*)$/;

/** OpenOCD's output as the console's lines: its errors and warnings, once each. { errors, warnings }. */
export function openocdMessages(text) {
  const errors = [], warnings = [], seen = new Set();
  for (const raw of String(text).split(/\r?\n/)) {
    const m = LINE.exec(raw.trim());
    if (!m) continue;
    const out = `${m[1] === 'Error' ? 'ERROR' : 'WARNING'}: OpenOCD: ${m[2]}`;
    if (seen.has(out)) continue;
    seen.add(out);
    (m[1] === 'Error' ? errors : warnings).push(out);
  }
  return { errors, warnings };
}
