In detail:

- **The nightly ISE tests' expectations brought up to date (#6567):** `test/ise/examples.test.js` builds the clock
  example by its name since #6180, `clock-fpga`, on the Mimas V2, the Elbert V2 and the S3 Starter Board;
  `test/ise/xise-interop.test.js` expects lock-fpga's HLS sources back from ISE as the HDL they were exported as
  (`src/penalty.c.vhd`, `src/typed.cpp.vhd`), as isqrt-fpga's: ISE reads no C, so the export writes each C / C++
  source's HDL and leaves the C behind (#2320). The same round trip, without ISE, in `test/project-zip.test.js`.
