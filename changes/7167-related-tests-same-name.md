In detail:

- **A pull request's tests: a module's name shared by another source no longer selects that one's tests (#7167):**
  `scripts/related-tests.mjs` took every test that quotes a changed file's basename (`'asm.js'`, `/asm.js'`) and the
  test `test/<name>.test.js`, so a change to `packages/silinx-msp430/src/asm.js` ran core/asm.js's and the PIC24
  assembler's tests. A module's quoted name with a path now names that module only: `'../core/asm.js'` is not the
  MSP430's `asm.js`, while a bare name (`'asm.js'`), a path that ends the module's (`'/js/git.js'`, `'./src/index.js'`),
  a template's (`` `${siteUrl}sw.js` ``) or a message's (`'unreachable /sw.js'`) still names it; and the unit test of
  its name is left out only when it imports another module of that name and not this one. A page script's own UI test
  and a data file's name (`'ci.yml'`, `'CLAUDE.md'`) as before. Measured against main on every module of web/js, core,
  server, scripts and packages: no test added, and the tests dropped are those that name or import another module of
  the same name. Test: related-tests (core's and the MSP430's `asm.js`, web/js's and server's `git.js`, `silinx.js`,
  `sw.js`).
