# silinx-cortexa

A Cortex-A9 emulator in JavaScript, with no dependency, the same in Node and in the browser: the compiled program run
instruction by instruction, in the ARM state (A32). It is written for Silinx, the IDE that will run it for the programs of
a Zynq-7000's processing system ([#4690](https://github.com/pmnmalo/Silinx/issues/4690)); no board of Silinx uses it yet.
It follows the ARM Architecture Reference Manual, ARMv7-A and ARMv7-R edition (DDI 0406C), whose sections its files name.

What stands behind its A32 instructions:

- LLVM's encodings: the tests' instructions are assembled by LLVM, never encoded by hand;
- C programs compiled by LLVM at five levels of optimization, whose results are those of the same C run natively on another
  computer;
- a model of each data instruction on unlimited integers, written apart from the engine's code but by the same author: it
  finds a slip, not a misunderstanding both share;
- Arm's own pseudocode, read for these points alone: the shifts and their carry, ADC, SBC and RSC, the instructions with S
  that write the PC, LDM and STM with the base in the list, the exceptions' entry and return addresses. It is the text of a
  later edition, the AArch32 state of Armv8-A (DDI 0597, 2024-12). The other instructions were not compared with Arm's text.

What it has:

- the A32 instructions of ARMv7-A, but for the floating-point and Advanced SIMD ones: the data processing, the multiplies,
  the media instructions (the parallel additions, the saturation, the packing, the bit fields), the loads and stores, LDM
  and STM with the User registers and the exception's return, the exclusives, the branches, the hints and the barriers;
- the modes but the Monitor one, their banked registers and SPSRs; the exceptions (undefined instruction, SVC, prefetch and
  data abort, IRQ, FIQ), their vectors at VBAR's address or the high one, their returns; WFI's and WFE's sleep;
- the CP15 registers a program's start uses: SCTLR, VBAR, the fault registers, the thread ones, the identification; the
  maintenance of the caches and the TLBs is accepted and does nothing;
- the exceptions said in the run's messages (`cpu.log`), once for each instruction.

What it does not have stops the run (`cpu.stopped`), with the instruction and its address, and nothing changed: a
floating-point or NEON instruction, the Thumb state, big-endian data, the Monitor mode, the MMU turned on, a CP15 register it
has not, and any encoding or use the architecture calls UNPREDICTABLE. An instruction the Cortex-A9 itself does not have
(SDIV, UDIV) is the undefined instruction's exception, as on the chip.

What it does not model:

- the time: one clock per instruction, assumed. The Cortex-A9 issues two instructions at once and out of order;
- the caches and the MMU: every address is a physical one. With the MMU off the memory is Strongly-ordered, where an
  unaligned access is UNPREDICTABLE: an alignment fault is taken, as reported of the Cortex-A9;
- a bus error is precise (a synchronous data abort), where a chip's may come later;
- the second core, the Security Extensions, the interrupt controller and the private timers: a part gives `cpu.irq` and
  `cpu.fiq`.

The C library of the browser edition's compiler (`@silinx/clang-arm`'s picolibc) has two routines in the Thumb state,
`strlen` and `memchr`: a program that calls one, `printf` of a string among them, stops there. The rest of it is A32 with
no floating-point nor NEON instruction.

No program of it was compared with a real chip, and none built by GCC was tried yet.

```js
import { Cpu, Bus } from 'silinx-cortexa';

const bus = new Bus();
bus.memory('ocm', 0, 1024);
bus.load(0, [0x05, 0x00, 0xa0, 0xe3, 0x01, 0x00, 0x80, 0xe2, 0x70, 0x00, 0x20, 0xe1]);   // mov r0, #5; add r0, r0, #1; bkpt #0
const cpu = new Cpu({ bus, debug: true });
cpu.run(100);
cpu.r[0];      // 6
cpu.halted;    // { reason: 'breakpoint', pc: 8 }
```

Its tests are in the Silinx repository (`test/cortexa-*.test.js`): each data instruction, assembled by LLVM, against a
model of its definition, and C programs against another computer's results, as said above.

Licence: MIT ([LICENSE](LICENSE)).
