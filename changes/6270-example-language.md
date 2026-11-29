In short:

- **New Project from a Verilog example is a Verilog project:** clock and pong keep their Verilog; the page's Preferred
  Language shows the example's.

In detail:

- **New Project's Preferred Language from its example (#6270):** the field's VHDL-93 was written over the example's own
  language, so clock and pong made from New Project were VHDL projects (New Source, the Test Bench Wizard and new drawings
  then in VHDL), while the MCP's new_project_from_example kept Verilog. Choosing an example now sets the field to its
  language (OK waits for it), and a System example's language is left alone. `test/ui/new-project-example-language.test.js`.
