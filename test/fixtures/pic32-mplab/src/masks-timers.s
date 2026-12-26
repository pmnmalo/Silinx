; Silinx's PIC32 oracle program (#10976): the bits a program writes: the timers, off.
; Copyright 2026 Pedro Maló, MIT.
watch PR1 TMR1 PR2 TMR2 PR3 TMR3 PR4 TMR4 PR5 TMR5
put PR1, 0xFFFFFFFF
get t0, PR1
put PR1, 0x0
get t0, PR1
put TMR1, 0xFFFFFFFF
get t0, TMR1
put TMR1, 0x0
get t0, TMR1
put PR2, 0xFFFFFFFF
get t0, PR2
put PR2, 0x0
get t0, PR2
put TMR2, 0xFFFFFFFF
get t0, TMR2
put TMR2, 0x0
get t0, TMR2
put PR3, 0xFFFFFFFF
get t0, PR3
put PR3, 0x0
get t0, PR3
put TMR3, 0xFFFFFFFF
get t0, TMR3
put TMR3, 0x0
get t0, TMR3
put PR4, 0xFFFFFFFF
get t0, PR4
put PR4, 0x0
get t0, PR4
put TMR4, 0xFFFFFFFF
get t0, TMR4
put TMR4, 0x0
get t0, TMR4
put PR5, 0xFFFFFFFF
get t0, PR5
put PR5, 0x0
get t0, PR5
put TMR5, 0xFFFFFFFF
get t0, TMR5
put TMR5, 0x0
get t0, TMR5
done: BEQ zero, zero, done
NOP
