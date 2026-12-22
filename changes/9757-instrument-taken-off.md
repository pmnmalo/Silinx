In short:

- In the browser edition, for a project kept in the browser's storage, taking the last instrument off a bench no longer erases its FPGA's top module and constraints.

In detail:

- **The last instrument taken off a bench (#9757):** in a project kept in the browser's storage, its one FPGA keeps its top module, its constraints
  file, its language and its Zynq PS program, which the save erased. A project that lost them has them again from a version
  kept before it (**Versions…**, `bench.circ.json`), or set again by hand: its files were never touched.
