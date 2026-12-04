In detail:

- **The PIC24 C debugger's test renamed (#7125):** test/pic24-c-debug.test.js, which tests the IDE's
  core/pic24-c-debug.js, is now test/c-debug-pic24.test.js, so the silinx-pic24 package's release workflow no longer takes
  it as one of the package's own tests (test/pic24-*.test.js, which import the package alone) and its check passes
  again.
