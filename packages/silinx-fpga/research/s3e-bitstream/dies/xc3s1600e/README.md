# The XC3S1600E's own bit database (#10099)

The files a Spartan-3E die needs besides the family's `bitdb/s3e-tiles.json`, measured with Silinx's own scripts
(`../../measure-die.mjs`, FG320 package) and ISE 14.7 on 2026-12-23 and 24. **The part is not offered**: no flow, page or
command reads this folder, and it is not in the npm package. The files move to `bitdb/` when what is left below is done.

| File | What it holds | Measured by | Agreement with ISE |
|---|---|---|---|
| `xc3s1600e-lut.json` | the LUTs of the 14,752 slices | 5 designs | the empty design byte-identical |
| `xc3s1600e-layout.json` | 157 words a frame, 1187 frames, the columns, the rows, the six clock rows' bits | the same and 9 designs | a clock through all six rows, byte-identical |
| `xc3s1600e-bram.json` | the 663,552 bits of the 36 block RAMs | 17 designs | no memory bit differs; see below |
| `xc3s1600e-fg320-pads.json` | the 250 pads: LVCMOS33 and LVCMOS25 measured (888), the other standards, drives, slews and pulls predicted (6,074) | 36 designs, and 30 that check the prediction | the 30 designs byte-identical |
| `xc3s1600e-tiles.json` | the 384 switches of the long-line splitters; the switches some tiles lack | 122 designs; ISE's device description | the 70 designs with no switch unknown to the family byte-identical |

A design ISE implemented from HDL (a counter, a flip-flop on each side of every clock row, first and last column of CLBs) is
byte-identical, with and without CRC.

Of ten feature designs implemented by ISE from HDL (block RAMs, multipliers, DCMs, shift registers), six are byte-identical, with
and without CRC. Three more use pad settings this data does not have (an output inverter or register), and one uses two DCM
switches the family's data lacks (`GCLK0->DCM_CLKIN`, `DCM_LOCKED->OMUX0`); those are the only bits that differ. The five with
block RAMs, 28 blocks in all, have no block RAM bit different. The 17 designs that measured the memories do: their blocks are
connected to nothing, and there ISE leaves clear 144 bits a block of `RAMB16:USED`, which it sets in connected ones.

## Not shown yet

- **The pads' registers, input delays, DDR and bidirectional settings**: not here. The other dies' pads do not agree on all of
  them, so they are measured or checked on this die.
- **Every DCM, multiplier and clock pad**: the family's data, checked on this die only where the ten designs use it.
- **The examples** against ISE, on this die.
- The device description (`devices/`), its timing and nextpnr's chip database for the die.

`test/s3e-xc3s1600e.test.js` checks the files, and writes four of the designs (Silinx's own, `test/fixtures/fpga/`) to the
frames of ISE's bitstreams.
