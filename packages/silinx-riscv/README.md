# silinx-riscv

A RISC-V emulator in JavaScript, with no dependency, the same in Node and in the browser: a 32-bit hart with the I, M
and C extensions, and A where a chip has it. It is written for Silinx, the IDE that will run it for the programs in C of
its ESP32-C3 board ([#9232](https://github.com/pmnmalo/Silinx/issues/9232)); no board of Silinx uses it yet. It is
written from the RISC-V Instruction Set Manual (volume I, Unprivileged, and II, Privileged) and from Espressif's ESP32-C3
Technical Reference Manual (version 1.4), chapter 1.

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

Its tests are in the Silinx repository (`test/riscv-*.test.js`): the RISC-V project's own test programs (riscv-tests) on
both cores, and the encodings of LLVM's assembler tests (`test/fixtures/riscv/`).

Licence: MIT ([LICENSE](LICENSE)).
