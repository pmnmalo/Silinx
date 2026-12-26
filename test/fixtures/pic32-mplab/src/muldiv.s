; Silinx's PIC32 oracle program (#10976): the multiply / divide unit.
; Copyright 2026 Pedro Maló, MIT.
li t0, 0x12345678
li t1, -7
li t2, 0x80000000
li t3, 0x00010000
MULT t0, t1
MFHI s0
MFLO s1
MULTU t0, t1
MFHI s0
MFLO s1
MADD t0, t0
MADDU t1, t1
MSUB t0, t1
MSUBU t0, t1
MFHI s0
MFLO s1
MUL s2, t0, t1
MFHI s0
MFLO s1
MULT t2, t2
MFHI s0
DIV t0, t1
MFLO s1
MFHI s0
DIV t1, t0
MFLO s1
DIVU t1, t0
MFLO s1
MFHI s0
DIV t2, t3
MFLO s1
li t4, -1
MTHI t0
MTLO t1
MFHI s0
MFLO s1
MADD t3, t3
done: BEQ zero, zero, done
NOP
