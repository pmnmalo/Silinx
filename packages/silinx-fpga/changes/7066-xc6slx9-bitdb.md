In detail:

- **The XC6SLX9's bit databases (#7066's phase 2):** `bitdb/s6/xc6slx9-lut.json`, `-iob.json`, `-hard.json`,
  `-pips-cmt.json`, `-cmt-settings.json` and `-cmt-input.json`, measured with ISE on the Mimas V2's part, and its CMT
  column (`CMT_FRAME`), its REGC frame (`s6-clocks.json`) and its CMTs' BUFGMUX bits (`CMT_REGC`, the other parts').
  An input inverted in its IOB (`IMUX::I_B`, as ISE packs an active-low input) now sets its pad's bit (#7207). The right
  I/O tiles' ILOGIC2 clock PIPs and a right HCLK row's GCLK12 joined `s6-pips-flow.json`. ISE's 92 CMT designs and 10
  of night 1's 12 examples have every bit predicted (lock and breadboard: their input flip-flops in the ILOGIC2s, #7218).
  `research/s6/gen-brampins6.mjs` measures the block RAMs' clock pins on designs ISE implements, and `ana-hard6.mjs
  --pins` subtracts the block RAMs' base settings. The Silinx toolchain does not implement the board yet. Tests:
  s6-slice, s6-iob, s6-hard, s6-cmtsites, s6-cmtpaths, s6-bitdb-browser.
