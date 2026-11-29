In detail:

- **The page's start without the PIC24's assembler (#6302):** since #5932 the System's build plan and Compile Firmware's
  page code imported `core/pic24-asm-node.js`, and with it silinx-pic24's assembler, at start-up (716 modules, 3802 KiB,
  over test/boot-size's budget of 712 / 3800, so every pull request's related-tests failed). `nodePic24Assembly` (which
  files a node's assembly program is) is a module of its own, `core/pic24-asm-program.js` (re-exported as before); the
  page loads the assembler on first use. 711 modules, 3777 KiB. `test/boot-size.test.js` guards it.
