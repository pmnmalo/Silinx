In short:

- **The gates example on the Mimas V2, the Elbert V2 and the Certus-NX Versa:** its LEDs light for the number set on the
  switches; before, the switches were read inverted.

In detail:

- **gates-fpga read its switches inverted on the boards whose switches read '0' when on (#9753):** the Mimas V2, the
  Elbert V2 and the Certus-NX Versa. A schematic has no `SW_LOW`: its drawing now has a 4-bit inverter after the
  switches on those boards, its test bench and its Try it stimuli inverted with it, in New Project, Design Properties and
  Change… (the MCP's `new_project_from_example`, `set_design_properties` and `change_device`), and taken away on another
  board; a drawing the user changed there is left as it is. Tests: example-levels.
