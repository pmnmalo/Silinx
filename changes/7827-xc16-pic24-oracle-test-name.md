In detail:

- **The PIC24 assembler's XC16 oracle test renamed (#7827):** `test/pic24-xc16-oracle.test.js` is now
  `test/xc16-pic24-oracle.test.js`. It is the IDE's test (it finds XC16 through the IDE's server), so it leaves
  silinx-pic24's own `test/pic24-*.test.js` set, which the package's release workflow runs with the package alone and
  whose check (`test/silinx-pic24-release-workflow.test.js`) failed on its import of `server-helpers.js`. The ISE
  runner's nightly (`ise.yml`) runs it under its new name.
