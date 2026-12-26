; Silinx's PIC32 oracle program (#10976): the exceptions, by their codes; each returns after its instruction.
; Copyright 2026 Pedro Maló, MIT.
li t0, 0x9D000000
li t1, 0x00400000
MTC0 t1, Status
MTC0 t0, EBase
MTC0 zero, Status
SYSCALL
li t2, 0x7FFFFFFF
ADD t3, t2, t2
ADDI t3, t2, 1
SUB t3, t2, t0
TEQ t2, t2
TNE t2, t2
TGE t2, zero
TLT t2, zero
TGEU t0, t2
TLTU t2, t0
TGEI t2, 5
TLTI t2, 5
TEQI zero, 0
TNEI zero, 0
TGEIU zero, 1
TLTIU zero, 1
li s1, 0xA0000401
LW t3, 0(s1)
LH t3, 0(s1)
SW t3, 0(s1)
SH t3, 0(s1)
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
