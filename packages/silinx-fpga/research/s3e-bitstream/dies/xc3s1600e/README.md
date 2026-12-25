# The XC3S1600E's own bit database (#10099)

**[Martijn Vervoort (Quiddle11)](https://github.com/Quiddle11) proposed the XC3S1600E and the Pano Logic G1 board (#10099) and wrote the first version
of both**, on 22 December 2026, before the files here were measured. Their data for the chip was right: every value they give equals
ours. That is the whole device description, the layout with its upper clock rows, the LUTs, the block RAMs and
the 888 pad values (LVCMOS33 and LVCMOS25 on the 250 pads).

The files a Spartan-3E die needs besides the family's `bitdb/s3e-tiles.json`, measured with Silinx's own scripts
(`../../measure-die.mjs`, FG320 package) and ISE 14.7 on 2026-12-23 and 24. **The part is not offered**: no flow, page or
command reads this folder, and it is not in the npm package. The files move to `bitdb/` when what is left below is done.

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

Ten feature designs implemented by ISE from HDL (block RAMs, multipliers, DCMs, shift registers), from which no value was taken, are
byte-identical, with and without CRC, with the two DCM switches of #10249. Of 42 more (the clocks of block RAMs and multipliers,
clock pads, side clock buffers, DCM settings) 27 are, and the other 15 differ only in DCM tiles with a switch the family's data
lacks (32 switches; 134 bits). The five of the ten
with block RAMs, 28 blocks in all, have no block RAM bit different. The 17 designs that measured the memories do: their blocks are
connected to nothing, and there ISE leaves clear 144 bits a block of `RAMB16:USED`, which it sets in connected ones.

## Not shown yet

- **The DCM tiles' switches** the family's data lacks (#10249: some clock, reset, phase shift and status routes): being measured,
  for every die. A design routed by ISE through one is not written whole; bitgen says which switch it does not know.
- **Every DCM, multiplier and clock pad**: the family's data, checked on this die only where the 52 designs use it.
- **The examples** against ISE, on this die.
- The device description (`devices/`), its timing and nextpnr's chip database for the die.

`test/s3e-xc3s1600e.test.js` checks the files, and writes five of the designs (Silinx's own, `test/fixtures/fpga/`) to the
frames of ISE's bitstreams.
