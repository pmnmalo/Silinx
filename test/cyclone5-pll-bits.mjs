// The PLL's bits of a Cyclone V .rbf read back (#9219's phase c), for test/pll-cyclone5-bits.test.js: the FPLL's fields and
// the global clock muxes' input selects of the two dies (the sx120f, the DE10-Nano's 5CSEBA6 and the DE1-SoC's 5CSEMA5; the
// e50f, the DE0-CV's 5CEBA4), with none of nextpnr-mistral's code.
//
// The positions are the Mistral project's, taken from its data at DeanoC/mistral's commit
// b28e30a36b5139aaed5a5d361a30b542e6b7c758 (nextpnr-mistral 0.2.0's): data/fpll-mux.txt, data/cmuxh-mux.txt and data/cmuxv-mux.txt (the
// fields' bits), data/<die>-pram.txt (the blocks' places), data/<die>-p2p.txt (the links), libmistral/cvd-<die>.cc and cv-files.cc's rbf_load (where the .rbf has
// them: the peripheral blocks' bits are in its first frames, never compressed). This reader was checked against Mistral's own
// mistral-cv (its decomp command, built from that commit). Mistral's tables are what nextpnr-mistral writes with too: a wrong
// entry in them would be wrong in both. That data is under the BSD 3-Clause licence:
//
//   Copyright (c) 2020-2021, Olivier Galibert. All rights reserved.
//   Redistribution and use in source and binary forms, with or without modification, are permitted provided that the
//   following conditions are met:
//   1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following
//      disclaimer.
//   2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following
//      disclaimer in the documentation and/or other materials provided with the distribution.
//   3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products
//      derived from this software without specific prior written permission.
//   THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
//   INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
//   DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
//   SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
//   LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
//   CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
//   SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

// a clock mux's input select, by its lane: the horizontal ones' and the vertical ones'
const HG = [[95, 96, 120, 127, 114, 88], [161, 162, 145, 165, 152, 154], [219, 220, 223, 209, 238, 212], [230, 252, 255, 275, 262, 236]];
const VG = [[167, 166, 165, 164, 163], [144, 143, 142, 141, 140], [121, 120, 119, 118, 117], [92, 91, 90, 89, 88]];
// a die's peripheral bits: 32 strips, a bit of each in every 32-bit word, the words of a frame between two of overhead, the last
// bit of the longest strip first; each FPLL's strip and first bit, by its place; the auxiliary bandgap's FPLL; the global clock
// muxes by their first global clock: their strip and first bit, their input selects, and the counter of the PLL the tests' clock
// pin reaches on each PLLIN (Mistral's p2p links; a lane's INPUT_SEL is 8 + the PLLIN)
const DIES = {
  sx120f: { frame: 227, longest: 9669, bandgap: '0,73',
    fplls: { '0,0': [0, 112], '89,0': [3, 7337], '0,73': [10, 4919], '0,55': [11, 1152], '0,31': [13, 3984], '0,14': [13, 4816] },
    muxes: { 0: { at: [12, 9136], sel: HG, counters: { 12: 8, 13: 7, 14: 6, 15: 5 } } } },   // (at (0, 35), from the FPLL (0, 14))
  e50f: { frame: 129, longest: 8226, bandgap: '0,37',
    fplls: { '0,0': [0, 112], '54,0': [3, 2551], '54,37': [7, 112], '0,37': [10, 2551] },
    muxes: { 0: { at: [12, 2368], sel: HG, counters: { 4: 0, 5: 1, 6: 2, 7: 3 } },   // (at (0, 22), from the FPLL (0, 0))
      4: { at: [1, 4791], sel: VG, counters: { 0: 8, 1: 7, 2: 6, 3: 5 } } } },   // (at (21, 0), from the same)
};

/** A .rbf's PLL bits, of a part's die: { plls: [{ at, …its fields, counters: [C0..C8's] }] (the enabled ones), auxBandgapOff, clockCounter(gclk) }. */
export function readPllBits(rbf, die) {
  const { frame, longest, bandgap, fplls: FPLLS, muxes } = DIES[die], start = (frame + 2) * 4 + 104 + 4;
  const bit = (strip, i) => { const at = longest - 1 - i; return (rbf[start + (strip >> 3) + at * 4 + Math.floor(at / frame) * 8] >> (strip & 7)) & 1; };
  const field = ([strip, first], bits) => bits.reduce((v, b, i) => v + bit(strip, first + b) * 2 ** i, 0);
  const run = (first, n) => Array.from({ length: n }, (_, i) => first + i);
  const read = (at, first, n = 1) => field(FPLLS[at], run(first, n));
  const pll = at => ({
    at, m: { high: read(at, 296, 8), low: read(at, 288, 8), odd: read(at, 372), preset: read(at, 576, 8), phase: read(at, 584, 3) },
    n: { high: read(at, 312, 8), low: read(at, 304, 8), bypass: read(at, 341) },
    k: read(at, 384, 32), fractional: read(at, 778, 2), vcoDiv: read(at, 376), bwctrl: read(at, 768, 4), cpCurrent: read(at, 784, 3),
    clkin: read(at, 760, 4), lockFilter: read(at, 416, 12), unlockFilter: read(at, 428, 3), directFeedback: read(at, 750), phases: read(at, 344, 8),
    counters: run(0, 9).map(c => ({ high: read(at, 16 * c + 8, 8), low: read(at, 16 * c, 8), odd: field(FPLLS[at], [(c < 4 ? 371 : 369) - c]),
      bypass: field(FPLLS[at], [(c < 4 ? 339 : 337) - c]), preset: read(at, 432 + 16 * c, 8), phase: read(at, 440 + 16 * c, 3), source: read(at, 600 + 2 * c, 2),
      on: field(FPLLS[at], [c < 4 ? 647 - c : 807 + c]) })),
  });
  return { plls: Object.keys(FPLLS).filter(at => read(at, 748)).map(pll), auxBandgapOff: read(bandgap, 641),
    clockCounter: gclk => { const { at, sel, counters } = muxes[gclk & 4]; return counters[field(at, sel[gclk & 3]) - 8]; } };
}
