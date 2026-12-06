In short:

- The G2553's flash controller: a program writes and erases its own flash.

In detail:

- **The G2553's flash controller (#7362):** src/flash.js, as SLAU144 chapter 7 has it: FCTL1, FCTL2 and FCTL3 with their
  password (0xA5 written, 0x96 read; another value, or a byte write, sets KEYV and is a PUC, KEYV kept until a
  power-on); the timing generator (FSSELx, FNx; fFTG outside 257-476 kHz said; its stopped clock FAIL); byte and word
  writes (30 fFTG cycles, a write's bits only cleared, a word written more than twice between erasures said), segment
  erases (4819 cycles) and mass erases (10593 cycles; the information memory too with ERASE and LOCKA clear) by a
  dummy write, block writes from the RAM (25, 18 each after, WAIT between them, 6 at the end); LOCK, LOCKA toggled by a
  1 written and protecting segment A; while BUSY the flash reads 0x3FFF (the CPU held on JMP $) and the interrupts wait
  (src/cpu.js `holdInterrupts`); the access violations of Table 7-3 and §7.3.7 (ACCVIFG, its NMI with ACCVIE, cleared
  as it is taken; LOCK set where the guide says); EMEX. src/bus.js gives the CPU's writes to the flash to it
  (`nvmWrite`, `nvmHold`). Tests: msp430-flash (the guide's flows), msp430-system (a write while locked: an access
  violation, said).
