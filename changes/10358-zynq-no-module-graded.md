In short:

- **A Zynq with no HDL module graded:** automatic grading takes a Zynq board with a C program and EMIO lines alone.

In detail:

- **A Zynq with no module of its own in automatic grading (#10358):** an exercise whose Zynq has a PS program and EMIO lines and no
  HDL module is graded by them, and by its function in the PL if it has one, where it was refused with "no top module". Its
  starter project has an empty program and the exercise's EMIO lines. A submission without the module that the exercise's
  device has is still refused.
