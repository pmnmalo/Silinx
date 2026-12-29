# silinx-cortexm

A Cortex-M emulator in JavaScript: the ARMv7-M core of the Cortex-M3 and Cortex-M4 and the ARMv8-M Mainline one of the
Cortex-M33, with no dependency, the same in Node and in the browser. It is written for Silinx, the IDE that runs it, and
its STM32 boards (the Blue Pill's STM32F103C8, the Nucleo-F401RE, the Nucleo-F446RE's STM32F446RE and the Black Pill's STM32F411CE): [#6647](https://github.com/pmnmalo/Silinx/issues/6647);
the Raspberry Pi Pico 2's RP2350 next ([#7038](https://github.com/pmnmalo/Silinx/issues/7038)). The permissive emulators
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
- the Cortex-M33's ARMv8-M Mainline ([#7038](https://github.com/pmnmalo/Silinx/issues/7038): the RP2350's
  core, from ARM's ARMv8-M Architecture Reference Manual, DDI 0553), in the Secure state its programs run in:
  - LDA, STL and their byte and halfword forms, LDAEX and STLEX (B, H);
  - TT, TTT, TTA, TTAT, with the SAU's regions (CTRL, TYPE, RNR, RBAR, RLAR);
  - SG, and BXNS and BLXNS to a Secure address (a call into the Non-secure state stops the run, said as not emulated);
  - MSPLIM and PSPLIM: an instruction taking the SP under its limit is a UsageFault (STKOF) that leaves the SP and
    the memory as they were; an exception's frame under it is not stacked, the SP left at the limit, a fault derived;
  - the Non-secure state's banked registers (MSP_NS, PSP_NS, their limits, PRIMASK_NS, BASEPRI_NS, FAULTMASK_NS,
    CONTROL_NS, SP_NS), CONTROL.SFPA, the SecureFault's SHCSR bits, SFSR, SFAR, NVIC_ITNS, CCR's STKALIGN read as one;
  - the FPv5-SP's VSEL, VMAXNM, VMINNM, VRINTA, VRINTN, VRINTP, VRINTM, VRINTR, VRINTZ, VRINTX, VCVTA, VCVTN, VCVTP,
    VCVTM, and MVFR2;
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

The parts (`PARTS`) are the STM32F103C8, the STM32F401RE, the STM32F411CE and the STM32F446RE, with their flash (read-only to the program, aliased at 0)
and SRAM (`createMcu`: the core and its memories alone). `createStm32` adds the peripherals the boards use, as ST's
reference manuals give them (RM0008 for the F1, RM0368 for the F4; since 0.2.0,
[#6647](https://github.com/pmnmalo/Silinx/issues/6647)'s phase 3):

- the RCC: HSI, HSE (a crystal, or the Nucleo's 8 MHz from outside through HSEBYP), the PLL, the AHB and APB
  prescalers, the peripherals' clock enables and resets; and the flash's wait states, checked against HCLK. A program's own system
  reset (AIRCR's SYSRESETREQ) resets them all, but RCC_CSR's reset flags and the Backup domain;
- the GPIO ports: the F1's CRL and CRH, the F4's MODER, OTYPER, PUPDR and AFR, with push-pull and open-drain outputs,
  pull-ups and pull-downs, floating inputs, and alternate functions on their pins; the F1's JTAG pins until AFIO's
  SWJ_CFG frees them;
- EXTI, with AFIO's or SYSCFG's line selection;
- the USARTs: their frames on the TX pin, the receiver from the RX pin or from a terminal, parity, 9 bits, stop bits,
  the errors and interrupts;
- the timers TIM1–TIM5 and TIM9–TIM11: up, down and centre-aligned counting, the preloads, the update event,
  output compare and PWM on the pins, one-pulse mode, input capture;
- ADC1's regular conversions, with their sampling times, the sequence, the internal channels, and the interrupt;
- SPI1 as a master ([#9039](https://github.com/pmnmalo/Silinx/issues/9039)): its frames as SCK's and MOSI's levels at
  PCLK2 / 2^(BR+1), in each mode (CPOL, CPHA), MSB or LSB first, 8 or 16 bits, MISO read at the sampling edges, frames
  back to back; NSS by SSM and SSI or its pin, driven by SSOE; the mode fault, the overrun, the interrupts (its slave
  mode, CRC, the bidirectional and receive-only modes and I²S are not modelled, said once);
- I2C1 as a master ([#9039](https://github.com/pmnmalo/Silinx/issues/9039)): open drain on SCL and SDA, SCL's phases
  from CCR in standard and fast mode, a peripheral's clock stretching heard; START, repeated START, STOP, the address
  and ADDR, AF, the transmitter's TXE and BTF, the receiver's ACK (POS) and RXNE, BTF, arbitration lost; the event and
  error interrupts (its slave mode is not modelled; 10-bit addresses, SMBus, PEC and DMA, said once);
- the flash interface's programming (phase 4): the keys, the F1's halfword programming and page erase, the F4's
  PSIZE widths and sector erase, their errors and interrupt; DBGMCU_IDCODE, the flash's size and the unique ID.

The core's halting debug is a probe's view over SWD: DHCSR (halt, resume, single step), DCRSR and DCRDR (the
registers while halted), DEMCR's VC_CORERESET (halted as it leaves a reset). A probe's accesses are privileged
(`cpu.dbg.probe(bus => …)`). Silinx programs the boards through it with a simulated ST-Link.

The RP2350 (`createRp2350`: the Raspberry Pi Pico 2's part, [#7038](https://github.com/pmnmalo/Silinx/issues/7038)'s
phase 2) is core 0 of the RP2350, a Cortex-M33, on its memory map, from the RP2350 datasheet and the Pico SDK's headers:

- its boot ROM, emulated rather than run (Raspberry Pi's needs the redundancy coprocessor, the OTP, the SHA-256):
  - the ROM's header and `rom_table_lookup`;
  - the flash's boot through the image's IMAGE_DEF block (VTOR, MSP, MSPLIM, the entry, as the ROM launches an Arm
    Secure executable);
  - the flash's functions (erase, program, `flash_op`), `reboot`, `get_sys_info`, `otp_access`; the others said
    not emulated;
- the flash (XIP, 4 MB) loaded from a UF2 file (`loadUf2`: the RP2350's families, the RP2350-E10 block ignored) or an
  ELF image; the SRAM (520 KB), BOOTRAM;
- the peripherals' atomic aliases (XOR, SET, CLR), RESETS (a block held in reset reads 0, said);
- the clocks: XOSC, ROSC, PLL_SYS, PLL_USB, CLOCKS (clk_ref, clk_sys, clk_peri…, the frequency counter), TICKS;
- IO_BANK0 and PADS_BANK0 (SIO's, the UARTs', the SPIs' and the I²Cs' functions, the overrides, the pads' isolation and pulls, the GPIO
  interrupts), SIO (GPIO, the spinlocks) and the GPIO coprocessor (CP0's MCR, MCRR, MRC, MRRC, as the SDK writes the
  pins);
- UART0 and UART1 (Arm's PL011: frames on the pins, the FIFOs, the interrupts with the receive timeout, its DMA
  requests by UARTDMACR since #9133);
- the DMA (its 16 channels, their alias layouts and triggers, CHAIN_TO, rings, BSWAP, the interrupts; paced by the
  SPIs', I²Cs', UARTs', PWM's and ADC's DREQs, its pacing timers (#9144), or none), since #9095;
- the PWM's 12 slices (free-running and phase-correct, the dividers, B's edges and gate, CC and TOP latched at the
  wrap, the wraps' interrupts and DREQs; their A and B on the pins), since #9138, and the ADC (GP26-GP29 by
  setAnalog or their levels, the temperature sensor; one conversion or START_MANY with DIV and RROBIN, the FIFO, its
  interrupt and DREQ), since #9139;
- SPI0 and SPI1 (Arm's PL022 as a master: its frames on SCK, TX and CSn in each mode, RX read, the FIFOs, the
  overrun, the interrupts) and I2C0 and I2C1 (Synopsys's DW_apb_i2c as a master: its commands as START, address, byte,
  ACK and STOP on SCL and SDA, open drain; the NACK's abort and its source, the FIFOs, the interrupts), since #9095;
- the QMI's direct mode (DIRECT_CSR, DIRECT_TX, DIRECT_RX, their FIFOs at CLKDIV's clock), the flash on it answering its
  status registers, their write enable and its JEDEC ID, since #11271;
- TIMER0 and TIMER1 (the µs count from TICKS or clk_sys, the alarms and their interrupts), the watchdog (its reboot),
  POWMAN, SYSINFO;
- the USB controller in device mode (since phase 3 of #7038: its DPRAM's buffers, SETUP, the bus reset, the
  interrupts), with a computer on its bus (`usbHost`): it enumerates the device as a CDC serial port (SET_ADDRESS, the
  configuration descriptor, SET_CONFIGURATION, DTR) and reads and writes it (`usbHost.onData`, `usbHost.write`);
- the double-precision coprocessor (CP4, and CP5, its Non-secure instance): every instruction of the datasheet's tables, a
  cycle each, so that the Pico SDK's sequences give IEEE 754's results to nearest even, denormals flushed to 0. What the
  datasheet leaves out is chosen: the save and restore words' layout, `RXVD`'s version (0), a NaN to an integer (0), and
  the first approximations of 1 / y and 1 / √x, which only the SDK's fast division and square root show, in their last bit.

MicroPython's own firmware for the Pico 2 (RPI_PICO2 v1.29.0's .uf2) runs on it to its REPL on that serial port.

Core 1, PIO, the DMA's other DREQs (PIO's, HSTX's…), the SPI's and I²C's slave modes, and the redundancy coprocessor are not modelled yet (each
said once when a program reaches it). Its pins are GP0-GP29, as the STM32's are named by their ports.

A peripheral with its clock off reads 0 and ignores writes, and the console says so once. The others the part has
(SPI2, I2C2, DMA…) read 0 and ignore writes, also said once. The part's time is in ps, from HCLK. Its pins report what
the part drives (`onChange`); outside levels are set with `setInput`, analog voltages with `setAnalog`.

```js
import { createStm32, readElf } from 'silinx-cortexm';

const soc = createStm32('stm32f401re', { hse: { hz: 8e6, bypassOnly: true } });
soc.load(readElf(elfBytes));
soc.onChange((pin, value, t) => console.log(pin, value, t));   // PA5 (LD2), ps
soc.runTo(1e12);              // a second
console.log(soc.cpu.log);     // the faults, a lockup, what the program did wrong
```

The RA4M1 (`createRa4m1`: the Arduino Uno R4's part, [#10124](https://github.com/pmnmalo/Silinx/issues/10124)) is a
Cortex-M4F with 256 KB of flash at 0 and 32 KB of SRAM, from Renesas's RA4M1 Group User's Manual: Hardware (R01UH0887):

- its clocks (HOCO at the option bytes' frequency, MOCO, LOCO, the sub-clock, a crystal and the PLL when the board has
  one), their dividers, PRCR's write protection, MEMWAIT, the operating modes' limits
  (OPCCR), the module stop bits;
- a start after a bootloader (`createRa4m1({ start: 0x4000 })`, the Uno R4's), the bootloader itself not run;
- its power-on and its software reset, with RSTSR0 to RSTSR2's flags and the registers each keeps;
- its ports, by PCNTR1 to PCNTR3 and by each pin's PFS (pull-up, open drain, the peripheral it is given to);
- the general PWM timers GPT0 to GPT7: saw and triangle waves, one-shot pulses, buffers, outputs, duties, events;
- the 14-bit ADC: single and continuous scans, 14 or 12 bits, sums and means, the self-diagnosis, the temperature sensor and
  the internal reference, each conversion's time (`createRa4m1({ avcc: 5 })`: its reference; `soc.setAnalog('P014', 2.5)`);
- SPI0 and SPI1: masters and slaves, with their slave selects or without, 8 to 32 bits, the parity, the loopbacks, their events;
- IIC0 and IIC1: masters and slaves on open-drain pins, with clock stretching, arbitration, low-holds, 7- and 10-bit addresses,
  the timeout, their events;
- the ICU's links from an event to the NVIC, AGT0 and AGT1 as timers, SCI0, SCI1, SCI2 and SCI9 as UARTs.

A stopped module reads 0 and ignores writes, said once, and so do the blocks not modelled yet (the DAC, the USB,
CAN…). Its pins are named as Renesas names them: P111, P301.

The tests are Silinx's (`test/cortexm-*.test.js`). They use programs assembled and compiled by LLVM (clang and lld
in WebAssembly, `@silinx/clang-arm`), whose results are checked against references computed apart.

It is not published on npm yet (`private`). Its release, as silinx-pic24's, comes once the boards use it.

Licence: MIT ([LICENSE](LICENSE)).
