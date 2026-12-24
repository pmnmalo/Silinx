# How the XC3S1600E's data was made (#10099)

**[Martijn Vervoort (Quiddle11)](https://github.com/Quiddle11) proposed the XC3S1600E and the Pano Logic G1 board (#10099) and wrote the first version
of both**, on 22 December 2026, before the files here were measured. Their data for the chip was right: every value they give equals
ours. That is the whole device description, the layout with its upper clock rows, the LUTs, the block RAMs and
the 888 pad values (LVCMOS33 and LVCMOS25 on the 250 pads).

Its files in `bitdb/` (`xc3s1600e-*.json`), what a Spartan-3E die needs besides the family's `s3e-tiles.json`, measured with Silinx's own scripts
(`../../measure-die.mjs`, FG320 package) and ISE 14.7 on 2026-12-23 and 24. The layout, LUT
and block RAM files are the ones Quiddle11 wrote, their values the same as ours; the pads' add ours to theirs. **The part is
not offered**: it is in `S3E_NOT_OFFERED` (`src/fpga/bitstream.js`), so no flow, page or command takes it, and its files are in no
package, release zip or page (`scripts/not-offered.mjs`), until a release of nextpnr has its chip database, which is built from
`bitdb/` and the device description.

| File | What it holds | Measured by | Agreement with ISE |
|---|---|---|---|
| `xc3s1600e-lut.json` | the LUTs of the 14,752 slices | 5 designs | the empty design byte-identical |
| `xc3s1600e-layout.json` | 157 words a frame, 1187 frames, the columns, the rows, the six clock rows' bits | the same and 9 designs | a clock through all six rows, byte-identical |
| `xc3s1600e-bram.json` | the 663,552 bits of the 36 block RAMs | 17 designs | no memory bit differs; see below |
| `xc3s1600e-fg320-pads.json` | the 250 pads: LVCMOS33 and LVCMOS25 measured (888), the other standards, drives, slews and pulls predicted (6,074); their registers, input delays, DDR and bidirectional settings predicted (27,446) | 36 designs; 30 and 103 that check the predictions | the 30 and the 103 designs byte-identical |
| `xc3s1600e-tiles.json` | the 384 switches of the long-line splitters; the switches some tiles lack | 122 designs; ISE's device description | the 70 designs with no switch unknown to the family byte-identical |

A design ISE implemented from HDL (a counter, a flip-flop on each side of every clock row, first and last column of CLBs) is
byte-identical, with and without CRC.

Of the pads' 27,446 register, delay, DDR and bidirectional settings, 25,244 were predicted alike by the other dies and are ISE's;
1,828, on which the other dies disagree, were chosen among theirs by ISE's bitstreams; 374 are one bit of 192 pads, the reverse set
/ reset's and not the input register's second flip-flop's.

58 feature designs implemented by ISE from HDL (block RAMs, multipliers, DCMs, shift registers, clock pads, side clock buffers, pad
registers), from which no value was taken, are byte-identical, the header apart, with the DCM tiles' switches measured for the
whole family (#10380). The 17 designs that measured the memories differ in one thing: their blocks are connected to nothing, and there
ISE leaves clear 144 bits a block of `RAMB16:USED`, which it sets in connected ones.

The power model's figures (`src/power.js`) are fitted to ISE's XPower on the course examples implemented for this die, as the other dies'.

## Not shown yet

- **Every DCM, multiplier and clock pad**: the family's data, checked on this die only where the 58 designs use it.
- **The pad registers' delays**: on eight of the designs Silinx's slowest clock is more than 4 % shorter than ISE's, up to 11.3 %.
- **nextpnr's chip database** of the die, in a release.

`test/s3e-xc3s1600e.test.js` checks the files, and writes five of the designs (Silinx's own, `test/fixtures/fpga/`) to the
frames of ISE's bitstreams.
