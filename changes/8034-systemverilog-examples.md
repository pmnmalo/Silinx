In short:

- **The examples in SystemVerilog:** every FPGA example opens with SystemVerilog as its Preferred Language, its drawings'
  HDL in `.sv` files; a user's guide page, *SystemVerilog*, says how to choose it, what the drawings generate and which
  toolchains build it.

In detail:

- **The examples in SystemVerilog (#8034, its fifth phase, the maintainer's D7):** no example of its own; every FPGA
  example made in SystemVerilog as New Project and `new_project_from_example` make it (`core/example-language.js`). Its
  tests run in it too: `test/examples-sv.test.js` (every example's console lines, its drawings' `.sv` files, no error,
  warning or design-check message, its testbench passing; on the Basys2-250 its bitstream the Verilog build's byte for
  byte, its warnings the same) and `test/examples-sv-s3e-s6`, `-lattice`, `-gowin`, `-xc7`, `-cyclone5` (the examples
  with drawings on every other board of the Silinx toolchain's lists, the same check, `test/examples-sv-lib.mjs`); Vivado
  builds them in SystemVerilog on its boards (`test/vivado/examples.test.js`, `VIVADO_TARGETS`). The helpers
  (`exampleProjectIn`: an example's project in a Preferred Language, through `exampleInLanguage`) in
  `test/examples-sv-lib.mjs`, the examples' own helpers unchanged. A user's guide page, `docs/user/en/systemverilog.md`; the specification
  (`docs/PROJECT.md`, `docs/SYSTEMS.md`) names SystemVerilog where it names the languages. The CLAUDE.md exception
  (ISE reads no SystemVerilog) is proposed on the issue, for the maintainer.
