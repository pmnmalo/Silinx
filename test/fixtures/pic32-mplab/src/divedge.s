; Silinx's PIC32 oracle program (#10976): the divisions with no defined result.
; Copyright 2026 Pedro Maló, MIT.
li t0, 0x12345678
li t2, 0x80000000
li t4, -1
DIV t2, t4
MFLO s1
MFHI s0
DIV t0, zero
MFLO s1
MFHI s0
DIVU t0, zero
MFLO s1
MFHI s0
done: BEQ zero, zero, done
NOP
