In short:

- **Drawings on the STM32 and MSP430 boards:** a state diagram, an ASM chart, a Petri net or a truth table on a
  Nucleo-F401RE, a Blue Pill, an MSP-EXP430G2ET or an MSP-EXP430FR2433 now gets its C, on the chip's own registers and
  the board's buttons and LEDs, with its [C] badge; Add Source offers the drawings there.

In detail:

- **A drawing's C on the STM32 and MSP430 boards (#7842):** in an STM32 node or an MSP430 node, a drawing is a unit of
  the node's C program, as a PIC24's is (`core/reactive-c-stm32.js`, `core/reactive-c-msp430.js`, the shared pin
  assignment `core/reactive-c-board-pins.js`): the STM32's GPIO registers by `stm32.h` (the ports' clocks, the F4's
  `MODER`, the F1's `CRL` / `CRH`, `IDR`, `BSRR`; the Blue Pill's JTAG port off when its pins are taken), the MSP430's by
  `msp430.h` (`PxDIR`, `PxIN`, `PxOUT`; the G2553's XIN / XOUT pins by `P2SEL`, the FR2433's buttons pulled up and
  `LOCKLPM5` cleared). Its pins: the node's GPIO interfaces, else the board's buttons and LEDs, then its free pins, the
  pins the board uses otherwise warned of. The old "a drawing's C … is not made yet" warning is gone: `new_source`,
  `make_target` and the Design pane's badge make it, an empty drawing's too (#7839); Add Source and Import Files offer
  the drawings on these boards (`core/source-types.js`). A Library drawing an STM32 or MSP430 node lists is made for its
  pins and built with its sources (the local server's arm-none-eabi-gcc and clang builds, the MSP430's build, the
  browser's). Tested by clang-arm on silinx-cortexm and msp430-elf-gcc on silinx-msp430, tick by tick against the
  reactive model, on the four boards.
