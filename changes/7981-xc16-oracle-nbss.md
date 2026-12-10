In detail:

- **The XC16 oracle's every-form source says its near section's attributes (#7981, #5936):** `.section .nbss, bss, near`
  (`test/fixtures/pic24-oracle/every-form.s`): xc16-as warned "Implied attributes for section '.nbss' are deprecated" of
  `.section .nbss, bss`, a warning the oracle's test did not expect (the ISE runner's nightly); the test checks every
  oracle source's `.nbss` and `.ndata` sections say `near`, without XC16.
