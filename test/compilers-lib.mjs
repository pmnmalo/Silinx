// The tests of the real compilers (#6019): XC16 (a PIC24 node's) and arm-none-eabi-gcc (a Zynq's PS program's), in
// their Docker images (silinx/xc16:2.10, silinx/arm-none-eabi:12.2). SILINX_TEST_COMPILERS says where the images are:
//   docker           this computer's Docker (the ISE runner's nightly: .github/workflows/ise.yml)
//   <config.json>    a config.json's path: its ssh settings, the ISE machine's images over ssh
//   silinx           XC16 alone, Silinx's (#7813: @silinx/xc16 in WebAssembly, server/xc16-open.js); arm-none-eabi-gcc not asked for
// Asked for, a compiler that is not there fails its test, said why, never skips it; not asked for, the test uses this
// computer's compiler when it has one, else it is skipped, said why.
import assert from 'node:assert/strict';
import fs from 'node:fs';

export const ASKED = process.env.SILINX_TEST_COMPILERS || '';

/** The config.json settings that point the compilers at the images asked for (this computer's XC16 when none is). */
export function compilersConfig(asked = ASKED) {
  // (none asked for: Microchip's XC16 on this computer, when it has one; Silinx's, the default, only when asked for, #7813)
  if (!asked) return { xc16: { mode: 'local' } };
  if (asked === 'docker') return { xc16: { mode: 'docker' }, armGcc: { mode: 'docker' } };
  if (asked === 'silinx') return { xc16: { mode: 'silinx' } };
  const cfg = JSON.parse(fs.readFileSync(asked, 'utf8'));
  return { ssh: cfg.ssh, xc16: { ...cfg.xc16, mode: 'ssh' }, armGcc: { ...cfg.armGcc, mode: 'ssh' } };
}

// (is `what` asked for: every compiler by docker or a config.json, XC16 alone by silinx)
const askedFor = (what, asked) => Boolean(asked) && (asked !== 'silinx' || what === 'XC16');

/** The compilers asked for, XC16 Silinx's when none is (a dependency, node_modules/@silinx/xc16: always there), for a
 *  test Silinx's XC16 passes too: it runs everywhere, and on Microchip's when that is asked for. */
export const ASKED_OR_SILINX = ASKED || 'silinx';

/** A test's skip: false when the compiler (detectXc16's, detectArmGcc's `tool`) is there or was asked for. */
export const skipWithout = (tool, what, asked = ASKED) => (tool.available || askedFor(what, asked) ? false : `no ${what} here (${tool.reason})`);

/** A test of Microchip's XC16's own files (its p24FJ1024GB610.inc and .gld, an assembly program's)'s skip when XC16 is
 *  Silinx's (#7813: its runtime its own, those files not in it); else false. */
export const microchipOnly = (tool) => (tool.via === 'silinx' ? 'Microchip\'s XC16\'s own .inc and .gld (an assembly program\'s), not in Silinx\'s XC16 (#7813)' : false);

/** The test's first check: the compiler asked for is there (its reason said when it is not). */
export const assertThere = (tool, what, asked = ASKED) => assert.ok(tool.available || !askedFor(what, asked), `${what}: SILINX_TEST_COMPILERS=${asked} asked for it, but ${tool.reason}`);
