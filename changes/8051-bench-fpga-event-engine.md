In detail:

- **A bench's FPGA on the event-driven engine (#8051, phase 1b):** an FPGA node's engine is chosen per FPGA (compiled by
  default, `core/system-engines.js`); on the event-driven engine it reads its board as the Board Emulator's event-driven
  engine does (its LEDs, digits and LCD), its timing generics divided as there; a module the compiled engine cannot
  compile runs on the event-driven one, the console's warning saying why.
