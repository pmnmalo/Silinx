// Silinx - the Spartan-6 devices of the Silinx toolchain (#722; the plan: research/s6/README.md, #1): the parts of
// the Nexys3, the Atlys, the Mimas V2 (#7066) and the EDGE Spartan 6 (#7364), their configuration facts as UG380 (Spartan-6 FPGA Configuration User Guide) documents
// them, until the measurements on ISE's bitgen (#724) replace them, and whether the open flow takes a part (the
// boards' parts, since #732 with no developer flag).
//
// Isomorphic ES module (browser + Node), no DOM.

/** The Spartan-6 parts of the boards: their packages and each one's board (boards, the first package's the .bit
 *  header's part), the IDCODE, the frame length in 16-bit words and the size of the configuration bitstream in bits
 *  (UG380's table, the packets and the frames), measured: false while they are the documents' values. */
export const S6_DEVICES = {
  xc6slx16: { device: 'xc6slx16', boards: { csg324: 'Nexys3' }, part: '6slx16csg324', idcode: 0x04002093, frameWords: 65, configBits: 3731264, measured: false },
  xc6slx45: { device: 'xc6slx45', boards: { csg324: 'Atlys' }, part: '6slx45csg324', idcode: 0x04008093, frameWords: 65, configBits: 11939296, measured: false },
  // (the Mimas V2's, #7066: its die, bit databases, chip database and -2 timing measured on ISE, #7130, #7222, #7281, #7328;
  // in the TQG144 the EDGE Spartan 6's, #7364: its pads' bits the CSG324's by site, #7378, in nextpnr's chip database, #7421)
  xc6slx9: { device: 'xc6slx9', boards: { csg324: 'Mimas V2', tqg144: 'EDGE Spartan 6' }, part: '6slx9csg324', idcode: 0x04001093, frameWords: 65, configBits: 2742528, measured: false },
};

/**
 * The steps of the Silinx toolchain for the Spartan-6 so far: the synthesis and its simulation model (#720), Map,
 * Place & Route, the static timing and the bitstream (#732: open-flow-s6.js, fpga/s6/timing.js, fpga/s6/bitgen.js).
 */
export const S6_OPEN_STEPS = ['synth', 'postsynth', 'translate', 'map', 'par', 'trce', 'bitgen', 'prombit'];
const STEP_NAMES = { synth: 'synthesis', postsynth: 'its post-synthesis simulation model', translate: null, map: 'Map', par: 'Place & Route', trce: 'the static timing', bitgen: 'the bitstream', prombit: null };

/**
 * Can the Silinx toolchain take this Spartan-6 part (dev 'xc6slx16', pkg 'csg324': one of its boards' packages)?
 * { available, steps (S6_OPEN_STEPS), reason }.
 */
export function s6OpenStatus(dev, pkg, part) {
  const d = S6_DEVICES[dev];
  const list = Object.values(S6_DEVICES).map(x => `${x.device.toUpperCase()} (${Object.entries(x.boards).map(([p, b]) => `${p.toUpperCase()}, ${b}`).join('; ')})`).join(', ');
  if (!d) return { available: false, reason: `the Silinx toolchain for the Spartan-6 is for the ${list} only: not the ${dev}` };
  const pkgs = Object.keys(d.boards);
  if (!pkgs.includes(pkg)) return { available: false, reason: `the Silinx toolchain for the Spartan-6 has the ${dev} in the ${pkgs.join(' and ')} package${pkgs.length > 1 ? 's' : ''} only: not the ${pkg}` };
  return { available: true, steps: S6_OPEN_STEPS,
    reason: `${part}: the Spartan-6: ${S6_OPEN_STEPS.map(x => STEP_NAMES[x]).filter(Boolean).join(', ')}` };
}
