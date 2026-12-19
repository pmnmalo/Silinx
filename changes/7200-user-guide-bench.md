In detail:

- **The user guide follows the project model (#7200):** it no longer names a kind of project (a single device,
  multi-device, Circuit or System project): it says what the bench holds (no device, one, several), in projects,
  examples, modes, designing, circuits, toolchains and features; a Library drawing is built in each device's own
  language. PROJECT.md: the MCP's `new_source` and `import_source` refuse as the interface does, with its words.
- **The MCP's texts say what the bench holds (#7200):** `project_info`'s first line `uno: one device on its bench, the
  Arduino Uno (ATmega328P)` (`a single device project on the …` before); `list_devices`' `Processor boards (each alone on
  a bench: new_project board):`; `add_bench`'s `the project 'p' has no processor board alone on its bench` and `p: a
  bench is made for a processor board alone (an Arduino, a Raspberry Pi Pico or an ESP32)`, with its Portuguese;
  `try_it`'s `model: a device alone on its bench is tried on its behavioral model (rtl); …`; `symbol_info`'s `bufgmux:
  not a symbol of a bench with no device (no FPGA)`; `new_project`'s description.
