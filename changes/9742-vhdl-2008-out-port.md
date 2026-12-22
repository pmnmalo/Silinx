In short:

- In VHDL-2008, a module may read its own output ports: Check Syntax no longer refuses it.

In detail:

- **An out port read in VHDL-2008 (#9742):** Check Syntax said `Object <q> of mode OUT can not be read.` in every project;
  VHDL-2008 lets an `out` port be read (IEEE 1076-2008 6.5.2). The design checks (Check Syntax, the check as one types, the
  labs, the grading, the MCP's `check_syntax`) now take each VHDL file in its standard: its own, its drawing's, its
  device's, else the project's. In VHDL-93 the error stays, in the same words.
