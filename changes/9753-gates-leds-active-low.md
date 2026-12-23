In short:

- **The gates example on the OrangeCrab with VGA:** its LEDs light for the prime numbers; before, they were lit for all
  the others.

In detail:

- **gates-fpga's LEDs were inverted on the boards whose LEDs light at '0' (#9753):** the OrangeCrab + VGA, whose LEDs are
  its RGB LED. A schematic has no `LED_LOW`: its drawing now has a 2-bit inverter before the LEDs there, its test bench and
  its Try it stimuli expecting them inverted, in New Project, Design Properties and Change… (the MCP's
  `new_project_from_example`, `set_design_properties` and `change_device`), and taken away on another board; as the
  switches' inverter, each on its own. Tests: example-levels.
