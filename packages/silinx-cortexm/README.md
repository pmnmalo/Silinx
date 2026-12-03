# silinx-cortexm

A Cortex-M emulator in JavaScript: the ARMv7-M core of the Cortex-M3 and Cortex-M4, with no dependency, the same in
Node and in the browser. It is written for Silinx, the IDE that runs it, and its STM32 boards (the Blue Pill's
STM32F103C8 and the Nucleo-F401RE): [#6647](https://github.com/pmnmalo/Silinx/issues/6647). The permissive emulators
did not fit: rp2040js is ARMv6-M (the Cortex-M0+) only, and Unicorn and QEMU are GPL. So this one is written from ARM's
ARMv7-M Architecture Reference Manual (DDI 0403E) and the Cortex-M3 and Cortex-M4 Technical Reference Manuals, as
silinx-pic24 was written from Microchip's manuals.

The core:

- the ARMv7-M instruction set, Thumb and Thumb-2:
  - data processing with its flags, shifts, multiply and divide;
  - loads and stores in every addressing mode, LDM, STM, PUSH, POP, LDRD, STRD, the exclusives;
  - branches, IT blocks, CBZ, CBNZ, TBB, TBH, bit fields, SSAT, USAT;
  - MRS, MSR, CPS, SVC, BKPT, WFI, WFE, SEV, the barriers.

- the Cortex-M4's DSP extension (since 0.2.0): the parallel additions and subtractions with GE and SEL, the
  saturating ones with Q, the extends with an addition, PKH, SSAT16 and USAT16, the halfword multiplies and the long
  ones. On a Cortex-M3 each is an undefined instruction, said as such;
- the Cortex-M4F's FPU (FPv4-SP, single precision, since 0.2.0):
  - its arithmetic, square root, fused multiply-adds, comparisons and conversions (integers, fixed point, half
    precision), its loads, stores and transfers;
  - FPSCR's rounding modes, flags, flush to zero and default NaN;
  - CPACR's access (NOCP when off);
  - CONTROL.FPCA and the exceptions' extended frame (S0–S15, FPSCR: stacked at once, the lazy stacking's values the
    same), FPCCR and FPDSCR;
- the registers: R0–R12, the banked MSP and PSP, LR, PC, xPSR, PRIMASK, FAULTMASK, BASEPRI and CONTROL;
- thread and handler modes, privileged and unprivileged;
- the exception model:
  - the vector table at VTOR;
  - the frame stacked and unstacked, aligned to 8 bytes with CCR.STKALIGN;
  - EXC_RETURN, priorities and their grouping (AIRCR.PRIGROUP), preemption, tail-chaining;
  - the faults: UsageFault, BusFault and MemManage, with their CFSR bits, BFAR and MMFAR; escalated to a HardFault
    (HFSR.FORCED); a lockup when the HardFault cannot be taken;
- the System Control Space: the NVIC (enables, pending and active states, priorities, STIR), the SCB (CPUID, ICSR,
  VTOR, AIRCR, SCR, CCR, SHPR, SHCSR, CFSR, HFSR), SysTick, and the DWT's cycle counter;
- the bit-band regions, the default memory map's execute-never regions;
- the cycles counted as the TRMs' tables give them: a taken branch adds the pipeline's refill (`cpu.refill`), and a
  divide takes 2 to 12 cycles by its quotient;
- WFI and WFE: the core sleeps in stretches up to its timers' next event;
- programs from an ELF file (its load addresses and symbols), an Intel HEX file or a binary.

The parts (`PARTS`) are the STM32F103C8 and the STM32F401RE, with their flash (read-only to the program, aliased at 0)
and SRAM. Their peripherals (RCC, GPIO, EXTI, USART, the timers, the ADC) come with the next phase. Until then, a
peripheral is a region of the bus (`bus.device(name, base, size, { read, write })`) plus, when it keeps time, a ticker
in `cpu.tickers` (`{ tick(cycles), next() }`). Its interrupt is `cpu.exceptions.setLevel(irq, high)` or
`cpu.exceptions.pulse(irq)`.

```js
import { createMcu, readElf } from 'silinx-cortexm';

const mcu = createMcu('stm32f401re');
mcu.load(readElf(elfBytes));
mcu.cpu.run(16e6);           // a second at the reset's 16 MHz
console.log(mcu.cpu.log);    // the faults, a lockup
```

The tests are Silinx's (`test/cortexm-*.test.js`). They use programs assembled and compiled by LLVM (clang and lld
in WebAssembly, `@silinx/clang-arm`), whose results are checked against references computed apart.

It is not published on npm yet (`private`). Its release, as silinx-pic24's, comes once its peripherals are in.

Licence: MIT ([LICENSE](LICENSE)).
