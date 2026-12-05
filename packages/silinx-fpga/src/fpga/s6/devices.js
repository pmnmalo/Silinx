// Silinx - the Spartan-6 devices of the Silinx toolchain (#722; the plan: research/s6/README.md, #1): the parts of
// the Nexys3, the Atlys and the Mimas V2 (#7066), their configuration facts as UG380 (Spartan-6 FPGA Configuration User Guide) documents
// them, until the measurements on ISE's bitgen (#724) replace them, and whether the open flow takes a part (the
// boards' parts, since #732 with no developer flag).
//
// Isomorphic ES module (browser + Node), no DOM.

/** The Spartan-6 parts of the boards: the part of a .bit header for the boards' package, the IDCODE, the frame
 *  length in 16-bit words and the size of the configuration bitstream in bits (UG380's table, the packets and the
 *  frames), measured: false while they are the documents' values. */
export const S6_DEVICES = {
  xc6slx16: { device: 'xc6slx16', pkg: 'csg324', board: 'Nexys3', part: '6slx16csg324', idcode: 0x04002093, frameWords: 65, configBits: 3731264, measured: false },
  xc6slx45: { device: 'xc6slx45', pkg: 'csg324', board: 'Atlys', part: '6slx45csg324', idcode: 0x04008093, frameWords: 65, configBits: 11939296, measured: false },
  // (the Mimas V2's, #7066: its die, bit databases, chip database and -2 timing measured on ISE, #7130, #7222, #7281, #7328)
  xc6slx9: { device: 'xc6slx9', pkg: 'csg324', board: 'Mimas V2', part: '6slx9csg324', idcode: 0x04001093, frameWords: 65, configBits: 2742528, measured: false },
};

/**
 * The steps of the Silinx toolchain for the Spartan-6 so far: the synthesis and its simulation model (#720), Map,
 * Place & Route, the static timing and the bitstream (#732: open-flow-s6.js, fpga/s6/timing.js, fpga/s6/bitgen.js).
 */
export const S6_OPEN_STEPS = ['synth', 'postsynth', 'translate', 'map', 'par', 'trce', 'bitgen', 'prombit'];
const STEP_NAMES = { synth: 'synthesis', postsynth: 'its post-synthesis simulation model', translate: null, map: 'Map', par: 'Place & Route', trce: 'the static timing', bitgen: 'the bitstream', prombit: null };

/**
 * Can the Silinx toolchain take this Spartan-6 part (dev 'xc6slx16', pkg 'csg324')?
 * { available, steps (S6_OPEN_STEPS), reason }.
 */
export function s6OpenStatus(dev, pkg, part) {
  const d = S6_DEVICES[dev];
  const list = Object.values(S6_DEVICES).map(x => `${x.device.toUpperCase()} (${x.pkg.toUpperCase()}, ${x.board})`).join(', ');
  if (!d) return { available: false, reason: `the Silinx toolchain for the Spartan-6 is for the ${list} only: not the ${dev}` };
  if (pkg !== d.pkg) return { available: false, reason: `the Silinx toolchain for the Spartan-6 has the ${dev} in the ${d.pkg} package only: not the ${pkg}` };
  return { available: true, steps: S6_OPEN_STEPS,
    reason: `${part}: the Spartan-6: ${S6_OPEN_STEPS.map(x => STEP_NAMES[x]).filter(Boolean).join(', ')}` };
}
