In short:

- The Cortex-M core: the ARMv7-M instruction set of the Cortex-M3 and M4 (Thumb and Thumb-2), the exception model,
  the NVIC, the SCB, SysTick and the DWT's cycle counter. Programs load from ELF, Intel HEX or binary into the
  STM32F103C8's and the STM32F401RE's memories.

In detail:

- **The core (#6647, phase 1):** `Cpu` (`src/cpu.js`): R0–R12, MSP and PSP, LR, PC, xPSR, the special registers, and
  the instruction cycle with the IT state. `src/thumb16.js` and `src/thumb32*.js` hold the instructions;
  `src/exceptions.js` the exception model, with tail-chaining, escalation and lockup; `src/scs.js` and
  `src/systick.js` the System Control Space. `Bus` (`src/bus.js`) holds the memories, the devices, the aliases and the
  bit-band; `readElf`, `readHex` and `readBinary` (`src/image.js`) read a program; `Mcu`, `PARTS` and `createMcu`
  (`src/mcu.js`) make a part. The M4's DSP and FPU instructions are not emulated yet.
