In detail:

- **Usability: today's project model (#9253, area A):** a new session, `test/usability/project-model.test.js`, goes
  through New Project's three starts (a Circuit, a Raspberry Pi Pico as a single device, its device renamed in its
  Properties, and Multi-device, with an FPGA board and an Arduino placed on its bench, one deleted, Undo, Redo). It then
  works on the uart-two-fpga example's Library and devices: a version saved, a module moved to the Library (Undo, Redo),
  a local copy of a Library module, a board changed for a Spartan-6's, and the version restored. After every step it
  checks the Design pane's rows, the project's files and sources, the bench's devices and cables, and the console's lines
  exactly (`test/usability/lib/bench-project.js`).
