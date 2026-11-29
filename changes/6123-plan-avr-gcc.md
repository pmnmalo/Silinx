In detail:

- **The build plan names avr-gcc (#6123):** a System's build plan said an Arduino node's sketch is "compiled by arduino-cli",
  though Silinx's avr-gcc builds it unless config.json names arduino-cli (#5934). Its entry's build is now `avr-gcc` and its
  line says "compiled by avr-gcc" (Build Plan's console lines, the Implement tree's tips, `check_system`'s plan): avr-gcc
  either way, arduino-cli running it too. `run_process firmware`'s refusal of a toolchain says avr-gcc as well. Tests:
  system-plan, system-build-all, avr-compile-server, xc16-compile-server, reactive-avr; the UI tests system-build-all and
  system-implement-tree, both interfaces.
