; Silinx's PIC32 oracle program (#10976): the bits a program writes: the timers' control, off.
; Copyright 2026 Pedro Maló, MIT.
watch T1CON T2CON T3CON T4CON T5CON
put T1CON, 0x7FFF7FFF
get t0, T1CON
put T1CON, 0
put T2CON, 0xFFFF7FFF
get t0, T2CON
put T2CON, 0
put T3CON, 0xFFFF7FFF
get t0, T3CON
put T3CON, 0
put T4CON, 0xFFFF7FFF
get t0, T4CON
put T4CON, 0
put T5CON, 0xFFFF7FFF
get t0, T5CON
put T5CON, 0
done: BEQ zero, zero, done
NOP
