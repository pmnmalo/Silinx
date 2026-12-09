In detail:

- **The assembly check's test follows the PIC24 examples in C (#7972, #7973, #7974):** "every example's assembly program
  checked clean" required ten programs at least. Since the PIC24 examples' programs became C (#7898) only the four AVR
  ones are left, and the nightly failed on Linux, Windows and macOS. It now names those four exactly. The PIC24 examples'
  assembly, kept as the tests' programs (`test/fixtures/pic24-asm/`), is checked clean as well. The product was right;
  only the test was stale. Tests only.
