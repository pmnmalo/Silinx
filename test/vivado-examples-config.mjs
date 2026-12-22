// The toolchain configuration test/vivado/examples.test.js builds the examples with (#1649), as test/ise-examples-config.mjs
// is ISE's: over ssh the builds go to a folder of their own in the configured one (SILINX_ISE_REMOTE_DIR, else the user's
// ssh.remoteDir: Docker on the ISE machine shares only some folders, #482), else ~/silinx-vivado; Vivado in its image; the
// user's ssh identity, sshArgs and port kept (userSshKeys, #6849).
// Called before the test points SILINX_CONFIG_DIR at its own configuration.
import { iseWorkBase } from '../server/toolchain.js';
import { EXAMPLES, SPARTAN7_BOARDS, XC7_TARGETS, VIVADO_TARGETS } from './examples-lib.mjs';
import { userSshKeys } from './ise-examples-config.mjs';

/** The boards test/vivado/examples.test.js builds the examples on: the 7-series' (but the Arty A7's, #6635: Vivado's builds
 *  of it not measured, #6661) and Vivado's own; each has its warnings in VIVADO_WARNINGS (#6985). */
export const VIVADO_TEST_BOARDS = [...new Set([...XC7_TARGETS.filter(t => t.board !== 'arty-a7'), ...VIVADO_TARGETS].map(t => t.board))];

/** host: null for the image on this machine (SILINX_ISE_HOST=local), else { user, host }. */
export function vivadoExamplesConfig({ host, image, env = process.env }) {
  if (!host) return { mode: 'silinx', docker: { platform: 'linux/amd64' }, vivado: { mode: 'docker', image } };
  const base = iseWorkBase('', env);
  const remoteDir = base ? `${base}/silinx-vivado` : 'silinx-vivado';
  return { mode: 'silinx', ssh: { host: host.host, user: host.user || '', ...userSshKeys(host.host, env), remoteDir }, vivado: { mode: 'ssh', image } };
}

/** Vivado's warnings of a run's log (CRITICAL WARNING and WARNING, its own: "[Synth 8-7129] …"), once each, sorted. */
export const vivadoWarnings = lines => [...new Set(lines.filter(l => /^(CRITICAL WARNING|WARNING): \[/.test(l))
  .map(l => l.replace(/\s+/g, ' ').trim()))].sort();

// the warnings Vivado gives on each example (test/vivado/examples.test.js, the comparison's results #3760), by board: none,
// but synthesis's on an output the design drives with a constant (traffic's unused LEDs, pong's decimal point: as the
// designs mean them; ISE's XST says nothing of them), and on two of stopwatch's registers
const constant = (top, port, v) => `WARNING: [Synth 8-3917] design ${top} has port ${port} driven by constant ${v}`;
const removed = (reg, file, line) => `WARNING: [Synth 8-6014] Unused sequential element ${reg}_reg was removed. [/work/src/src/${file}:${line}]`;
const warnings = {
  ...Object.fromEntries(EXAMPLES.map(n => [n, []])),
  'traffic-fpga': [constant('top', 'led[2]', 0), constant('top', 'led[3]', 0), constant('top', 'led[4]', 0)],
  'pong-fpga': [constant('pong', 'dp', 1)],
  // (#10373) stopwatch's to_decimal registers its value once per multiplier, x1, x2 and x3, as XST needs (one register shared
  // leaves bits unconnected, Xst:2677, #5654): equal, so Vivado keeps x1 and says it removed the other two, on every board
  'stopwatch-fpga': [removed('x2', 'to_decimal.vhd', 48), removed('x3', 'to_decimal.vhd', 49)],
  // (#6872) lock's led(3), '0' on every board (run on the Basys 3; the Boolean and the Urbana, #6643)
  'lock-fpga': [constant('top', 'led[3]', 0)],
  // the light8080 processor, as it is (#2544): its registers' bits it never reads
  'micro80-fpga': ['WARNING: [Synth 8-3936] Found unconnected internal register \'IR_reg\' and it is trimmed from \'8\' to \'6\' bits. [/work/src/src/light8080.vhdl:297]',
    'WARNING: [Synth 8-3936] Found unconnected internal register \'daa_res9_reg\' and it is trimmed from \'9\' to \'8\' bits. [/work/src/src/light8080.vhdl:746]'],
};
// (#3895) the Arty S7's 12 MHz clock: vga's pixel every clock (DIV 1), its pace counter unused; the Zybo Z7's 125 MHz: none
// (blinky's debounce counters of 22 bits since #3922, of 2 counting ticks since #4377)
// (#6985: the Cmod A7's 12 MHz clock the same)
const twelveMhz = { ...warnings, 'vga-fpga': [removed('pace', 'vga_sync.vhd', 50)] };
export const VIVADO_WARNINGS = {
  basys3: warnings, 'nexys-a7': warnings,
  'arty-s7': twelveMhz, 'cmod-a7': twelveMhz,
  'zybo-z7': warnings,
  // (#4682: the Arty Z7's 125 MHz and XC7Z020 as the Zybo Z7's: the same)
  'arty-z7': warnings,
  // (#4692: the PYNQ boards' and the Cora Z7's too, the same clock; the PYNQ-Z2's and the Cora Z7's not yet run on a Vivado)
  'pynq-z1': warnings, 'pynq-z2': warnings, 'cora-z7': warnings,
  boolean: warnings, urbana: warnings,
};
// the design rule check's findings on each example: none, but Vivado's performance advice on stopwatch's DSP48 multipliers (its
// division by constants): their product not registered in them, DPOP-2 (#10374: measured on the Cmod A7; their value is, in
// their input registers, since #5654: no DPIP-1): [rule, severity, description, checks]
export const VIVADO_DRC = { 'stopwatch-fpga': [['DPOP-2', 'Warning', 'MREG Output pipelining', 3]] };
// a Zynq-7000's PL alone (the Zybo Z7's, the Arty Z7's, the PYNQ boards', the Cora Z7's: no processing system set up) has Vivado's advice
// ZPS7-1 on every design
const ZPS7 = ['ZPS7-1', 'Warning', 'PS7 block required', 1];
/** A board's example's DRC findings: VIVADO_DRC's, the board's. */
export const vivadoDrc = (board, name) => {
  const own = VIVADO_DRC[name] || [];
  // (#6643, #6842: on the Spartan-7 Vivado gives none of this advice on a DSP48E1)
  if (SPARTAN7_BOARDS.includes(board)) return own.filter(r => !/^DP/.test(r[0]));
  if (board === 'zybo-z7' || board === 'arty-z7' || board === 'pynq-z1' || board === 'pynq-z2' || board === 'cora-z7') return [...own, ZPS7];
  return own;
};
