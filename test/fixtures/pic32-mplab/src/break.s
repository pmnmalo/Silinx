; Silinx's PIC32 oracle program (#10976): BREAK's exception.
; Copyright 2026 Pedro Maló, MIT.
li t0, 0x9D000000
li t1, 0x00400000
MTC0 t1, Status
MTC0 t0, EBase
MTC0 zero, Status
BREAK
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
