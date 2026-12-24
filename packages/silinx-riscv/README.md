# silinx-riscv

A RISC-V emulator in JavaScript, with no dependency, the same in Node and in the browser: a 32-bit hart with the I, M
and C extensions, and A where a chip has it. It is written for Silinx, the IDE that will run it for the programs in C of
its ESP32-C3 board ([#9232](https://github.com/pmnmalo/Silinx/issues/9232)); no board of Silinx uses it yet. It is
written from the RISC-V Instruction Set Manual (volume I, Unprivileged, and II, Privileged) and from Espressif's ESP32-C3
Technical Reference Manual (version 1.4): the core's chapter 1, and those of the peripherals below.

What it has:

- RV32I, M, C, Zicsr and Zifencei; the A extension (LR.W, SC.W, the AMOs) on the cores that have it;
- the machine and user modes: ECALL, EBREAK, MRET, WFI, mstatus (MIE, MPIE, MPP, MPRV, TW), mtvec direct or vectored,
  mepc, mcause, mtval, mscratch; mcycle and minstret with their user views and mcounteren;
- the exceptions, each with what was wrong in the run's messages (`cpu.log`), said once per instruction: an illegal
  instruction, an access with no memory, a store to a read-only one, a misaligned access where the core refuses it. A
  handler that raises an exception at its own first instruction stops the run (`cpu.stuck`);
- the standard's software, timer and external interrupts (`StandardInterrupts`), or a chip's own controller given in
  their place (`interrupts`): an object whose `next` is the code of the interrupt to take, 0 for none;
- the time in cycles, with timers that are told it lazily (`cpu.tickers`), and WFI's sleep to their next event.

Its cores (`CORES`):

- `rv32imac`: the standard's, as a small RV32IMAC core has it (a misaligned access is an exception);
- `esp32-c3`: Espressif's RV32IMC core: its identification, mtvec (vectored only, at a multiple of 256), its interrupts'
  codes 1 to 31 with no mie and no mip, MRET leaving MPIE at 0, its performance counter (mpcer, mpcmr, mpccr) and its
  CPU GPIO registers.

What it does not do, or assumes:

- the manual gives no cycles for each instruction. An instruction takes 1, a jump or a taken branch 3 (2 on `rv32imac`),
  a division 33: assumed, not measured. The caches and the flash's wait states are not modelled;
- the ESP32-C3's manual lists no exception for a misaligned access: it is done, as one access;
- the physical memory protection and the triggers: their registers keep what is written, with no effect, said once;
- the performance counter's hazards and idle cycles are not counted, said once;
- no supervisor mode, no floating point, no debug mode.

No program of it was compared with a real chip.

```js
import { Cpu, Bus } from 'silinx-riscv';

const bus = new Bus();
bus.memory('ram', 0x80000000, 1024);
bus.load(0x80000000, [0x15, 0x45, 0x05, 0x05, 0x02, 0x90]);   // c.li a0, 5; c.addi a0, 1; c.ebreak
const cpu = new Cpu({ bus, core: 'esp32-c3', pc: 0x80000000, debug: true });
cpu.run(100);
cpu.x[10];     // 6
cpu.halted;    // { reason: 'breakpoint', pc: 0x80000004 }
```

## The ESP32-C3

`Esp32c3` (`src/esp32c3.js`) is the chip around that core: what a first program uses of it.

- **Memories:** the 384 KB of SRAM by its data and its instruction addresses (aligned words only by the latter), the 16
  KB before them, the RTC memory.
- **Clocks:** the CPU at 20 MHz after a reset, then as the program sets it: the crystal's 40 MHz divided, the PLL's 80 or
  160 MHz, the fast RC oscillator's 17.5 MHz divided; the APB's from it.
- **Interrupt matrix:** the peripherals' sources to the CPU's 31 interrupts, their priorities, threshold, level or edge.
- **System timer:** its two counters at 16 MHz and its three alarms, once or periodic.
- **Pins:** GPIO0 to GPIO21, with the GPIO matrix, the pulls, the open drain and the interrupts on an edge or a level.
- **UART0 and UART1:** their FIFOs, their baud rate, 5 to 8 bits, parity, stop bits, the errors, the interrupts.
- **Watchdogs:** the timer groups', the RTC's and the super watchdog, on after a reset as the ROM leaves them: a program
  that does not turn them off is reset, and told so.

- **Busy waits:** a loop that only looks at the system timer, at a pin or at a UART's flag is not run turn by turn: it is
  passed to its end, or to the next event, the state after it the one its turns would leave (`src/esp32c3-wait.js`; what is
  not the ESP32-C3's own is `src/busy-wait.js`, for another chip's core to use).

What it does not do, or assumes:

- the ROM (its boot and its functions) and the flash are not there: `load` puts an image's segments in the memories and
  starts it at its entry;
- the other peripherals (the timer groups' timers, the LED PWM, SPI, I²C, the ADC, RMT, the DMA, the USB serial port, the
  radio…): those with a name here read 0 and ignore writes, said once; an address of no peripheral is an access fault;
- a clock changes at once; the RC oscillators run at their nominal frequencies; a peripheral whose clock is stopped runs
  on, said once;
- the CPU's, the core's and the system's resets are one, the whole chip's, with its own cause.

`Esp32c3Node` (`src/esp32c3-node.js`) is the chip as a node of a Silinx bench: `run(t1, inputEvents)`, the time in
picoseconds, returns the changes of its pins.

```js
import { Esp32c3Node } from 'silinx-riscv';

const node = new Esp32c3Node({ image: { entry: 0x40380000, segments: [{ address: 0x40380000, data: bytes }] } });
const { outputs } = node.run(1e9, [{ t: 5e8, pin: 'GPIO9', value: 0 }]);   // 1 ms, GPIO9 low at its half
node.messages();   // [{ kind: 'error' or 'warning', time, text }]
```

## Its tests

They are in the Silinx repository (`test/riscv-*.test.js`): the RISC-V project's own test programs (riscv-tests) on
both cores, and the encodings of LLVM's assembler tests (`test/fixtures/riscv/`); the ESP32-C3's peripherals
(`test/esp32c3-*.test.js`), by assembled programs, against the values its manual gives.

Licence: MIT ([LICENSE](LICENSE)).
