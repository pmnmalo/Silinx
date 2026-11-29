In detail:

- **The PIC24 assembly build's test renamed (#6310):** `test/pic24-asm-node.test.js` tests the IDE's
  `core/pic24-asm-node.js` and imports server/ and core/, but every `test/pic24-*.test.js` is silinx-pic24's own (its
  release workflow runs them on the package alone), so `test/silinx-pic24-release-workflow.test.js` failed; it is
  `test/system-pic24-asm.test.js` now.
