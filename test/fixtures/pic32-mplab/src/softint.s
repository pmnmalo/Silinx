; Silinx's PIC32 oracle program (#10976): the software interrupts, their priorities, one inside the other.
; Copyright 2026 Pedro Maló, MIT.
watch IFS0 INTSTAT
li t0, 0x9D000000
li t1, 0x00400000
MTC0 t1, Status
MTC0 t0, EBase
MTC0 zero, Status
li t2, 0x100
MTC0 t2, IntCtl
li t2, 0x00800000
MTC0 t2, Cause
put INTCONSET, 0x1000
put IPC0SET, 0x000C0800
put IPC0SET, 0x00000C00
put IEC0SET, 6
EI zero
li t2, 0x00800100
MTC0 t2, Cause
NOP
NOP
NOP
NOP
NOP
li t2, 0x00800200
MTC0 t2, Cause
NOP
NOP
NOP
NOP
NOP
done: BEQ zero, zero, done
NOP
.org 0x9D000300
MFC0 k0, Cause
MFC0 a0, SRSCtl
MTC0 zero, Cause
li t2, 0x00800000
MTC0 t2, Cause
put IFS0CLR, 2
ERET
NOP
.org 0x9D000400
MFC0 k0, Cause
MFC0 a0, SRSCtl
li t2, 0x00800000
MTC0 t2, Cause
put IFS0CLR, 4
ERET
NOP
