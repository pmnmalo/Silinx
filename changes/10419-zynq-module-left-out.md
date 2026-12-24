In short:

- **A Zynq's exercise solved in C alone:** a submission may leave out the HDL module and do everything in its C program.

In detail:

- **A submission's Zynq without the module the exercise's device has (#10419):** with its PS program and its EMIO lines it is graded
  by what its pins do, where it was refused with "no top module". One that is not complete without a module is refused with what it
  lacks: the program, the EMIO lines, or the module its register map needs. An FPGA that is no Zynq needs its module, as before.
