In short:

- **Constrained-random test benches in the Test Bench Wizard:** *Constrained random* on its Input Vectors page
  (constraints, sequences, seed, New Seed, Keep as a directed test), and *Fill Expected from Reference Model* (a C or
  Python function of the project) on its vectors page; in Portuguese too.

In detail:

- **The Test Bench Wizard's constrained-random stimulus and reference model in the interface (#8689):**
  web/js/tbwizard-random.js (the constraints, the sequences' lines, New Seed, Keep as a directed test; the vectors drawn
  by core/testbench-random.js; the Summary's seed, sequences and cover points; the Console's seed) and
  web/js/tbwizard-model.js (the project's C and Python files, the function, the latency, Fill Expected from Reference
  Model by core/refmodel.js). Written in docs/SPECIFICATION.md and the user guide (verifying.md).
