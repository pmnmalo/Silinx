In detail:

- **The usability tests' project model follows #7839 (#7944):** an empty state diagram and an empty ASM chart are modules
  from the start, their HDL made from them (their rows `ctl [FSM*] [Schematic] [VHDL-93]`, `seq [ASM*] [VHDL-93]`, their
  HDL files in silinx.json, the console's "generated from" lines), where `test/usability/project-lifecycle.test.js` still
  expected rows of their files and no HDL, and failed at its New Source step.
