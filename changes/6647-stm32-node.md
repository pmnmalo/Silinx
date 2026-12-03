In detail:

- **A System's STM32 node (#6647, phase 3):** `core/system-sim-stm32.js`, its `Stm32Board` and `stm32Contract`, run a
  Blue Pill's or a Nucleo-F401RE's firmware (the ELF Silinx builds, an Intel HEX or a binary) behind the node contract.
  - Its ports are the part's pins at 3.3 V.
  - Its fidelity notes say what silinx-cortexm models and omits.
  - Its messages are a fault, a lockup or a peripheral not modelled.
  - The boards around it and its kind in a System document come with the boards' phase.
- **Its tests (#6647):** system-sim-stm32. A firmware built by clang meets the contract. LD2 blinks at its
  milliseconds, and B1, pressed by an input event, changes it; its state is saved and restored with the same outputs.
  The ELF, HEX and binary give the same run, and the messages have their kinds and times.
