In short:

- **VHDL-93 or VHDL-2008:** a project's Preferred Language is VHDL-93, VHDL-2008 or Verilog, in New Project and in
  Design Properties; a VHDL source's badge says the project's standard, `[VHDL-93]` or `[VHDL-2008]`.

In detail:

- **The VHDL standard per project (#6147):** `core/preferred-language.js` (the three choices; the standard in the
  project's `vhdlStandard`, `2008` or none for VHDL-93, every project of before; `preferredLanguage` still `vhdl` or
  `verilog`); New Project's and Design Properties' Preferred Language (VHDL-93 to VHDL-2008 or back makes no drawing
  again, its console line *Preferred Language: VHDL-2008.*); the Design pane's, Simulate's, a schematic component's, a C
  source's and a translation's HDL badge `[VHDL-93]` / `[VHDL-2008]` (`hdlBadge`); the MCP's `new_project` `language`
  and `set_design_properties` `preferred_language` take `vhdl-93`, `vhdl-2008`, `verilog` (`vhdl` still, VHDL-93),
  their data the `language`; the ISE project's *VHDL Source Analysis Standard* `VHDL-200X` written and read; Vivado's
  `read_vhdl -vhdl2008`; the standard kept by an import, a zip and the browser's storage. The docs' badges.
