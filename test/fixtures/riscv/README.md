# The RISC-V emulator's references

What `test/riscv-*.test.js` check `packages/silinx-riscv` against ([#9232](https://github.com/pmnmalo/Silinx/issues/9232)):
other projects' work, used by the tests only and not shipped with Silinx.

- `riscv-tests/`: test programs of [riscv-tests](https://github.com/riscv-software-src/riscv-tests), the RISC-V
  project's own (commit `d11abcf`), as they are: the RV32I, M and A programs (`rv64ui` and `rv64ua` hold the text that
  its `rv32ui` and `rv32ua` include), `rvc.S`, and the macros they use. Copyright 2012-2015 The Regents of the University
  of California, under the licence in [riscv-tests/LICENSE](riscv-tests/LICENSE).
- `llvm-encodings.json`: instructions and their encodings, taken from the assembler tests of
  [LLVM](https://github.com/llvm/llvm-project) (`llvm/test/MC/RISCV`, commit `1bb94eb`: `rvi-valid.s`,
  `rv32i-only-valid.s`, `rvm-valid.s`, `rvc-valid.s`, `rv32c-only-valid.s`, `rvzaamo-valid.s`, `rvzalrsc-valid.s`,
  `priv-valid.s`, `compress-rv32i.s`). Under the Apache License 2.0 with LLVM Exceptions,
  [LICENSE-LLVM.txt](LICENSE-LLVM.txt). Changed: only each instruction's text and bytes were kept, as JSON.
  - `encodings`: the text and its bytes in the memory's order;
  - `illegal`: the same, of instructions the emulated cores have not;
  - `compressed`: a 32-bit instruction and the 16-bit word LLVM compresses it into.
