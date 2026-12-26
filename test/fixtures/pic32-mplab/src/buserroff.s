; Silinx's PIC32 oracle program (#10976): BMXCON: the bus errors of the data and of the instructions turned off, then on.
; Copyright 2026 Pedro Maló, MIT.
watch BMXCON
li t0, 0x9D000000
li t1, 0x00400000
MTC0 t1, Status
MTC0 t0, EBase
MTC0 zero, Status
put BMXCON, 0x00000042
li s1, 0xBF000000
li t3, 0x11
LW t3, 0(s1)
SW t0, 0(s1)
li s1, 0xA0100000
LW t3, 0(s1)
SW t0, 0(s1)
put BMXCON, 0x00020042
LW t3, 0(s1)
NOP
put BMXCON, 0x001D0042
LW t3, 0(s1)
NOP
done: BEQ zero, zero, done
NOP
.org 0x9D000180
MFC0 k0, Cause
MFC0 k1, EPC
ADDIU s0, s0, 1
ADDIU k1, k1, 4
MTC0 k1, EPC
ERET
NOP
