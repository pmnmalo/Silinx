In short:

- A Zynq's PS program that uses a packed structure is compiled with no unaligned access, which the processor does not
  allow as Silinx starts it.

In detail:

- **A Zynq's PS programs compiled with `-mno-unaligned-access` (#9686):** Silinx's startup leaves the MMU off, where the
  architecture allows no unaligned access, and GCC and clang made some for a packed structure's fields. Both editions'
  compilers take the option (`PS_CFLAGS`, `core/zynq-ps-compile.js`). The PS programs of uart-zynq and regs-zynq
  compile to the same bytes as before with the browser edition's clang. Not tried on a board, nor with GCC.
