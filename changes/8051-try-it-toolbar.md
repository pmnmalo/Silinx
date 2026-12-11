In short:

- **The toolbar's Emulate is Try it:** the main toolbar's Emulate Behavioral Model and the design flow's Emulate step
  are Try it, which runs the device on its board (a bench of several devices: the whole bench); a device's Processes
  have Try it where Emulate was, and the Tools menu's Board Emulator is gone.

In detail:

- **Emulate's last entry points outside its task retired (#8051, phase 5b, its second part):** a single device's
  Processes have Try it (its top module's) where Emulate and its models were; the main toolbar's Emulate Behavioral
  Model and the design flow's Emulate step are Try it ("Try it: the design on its board"), the project's
  (`web/js/try-it.js` `tryProject`): its device's, or a bench of several devices' whole bench; the Tools menu's Board Emulator
  removed, and its MCP parity entry. A single device's Try it runs its behavioral model, as the MCP's `try_it` (its
  netlist models in Try it: #8118). The Board Emulator's own UI tests open it through `openEmulator`
  (`test/ui/board-emulator.js`) until phase 6.
