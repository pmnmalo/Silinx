; Silinx's PIC32 oracle program (#10976): the core timer interrupt, by its vector.
; Copyright 2026 Pedro Maló, MIT.
watch IFS0 IEC0 IPC0 INTCON INTSTAT
li t0, 0x9D000000
li t1, 0x00400000
MTC0 t1, Status
MTC0 t0, EBase
MTC0 zero, Status
li t2, 0x20
MTC0 t2, IntCtl
li t2, 0x00800000
MTC0 t2, Cause
put INTCONSET, 0x1000
put IPC0SET, 0x9
put IEC0SET, 1
MTC0 zero, Count
li t2, 14
MTC0 t2, Compare
EI zero
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
done: BEQ zero, zero, done
NOP
.org 0x9D000200
ADDIU s1, s1, 1
MFC0 k0, Cause
MTC0 zero, Compare
put IFS0CLR, 1
ERET
NOP
