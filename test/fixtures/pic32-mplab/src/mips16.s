; Silinx's PIC32 oracle program (#10976): MIPS16e: arithmetic, shifts, memory, branches, the calls and the way back to MIPS32.
; Copyright 2026 Pedro Maló, MIT.
li v0, 0x80000234
li v1, 0x12345678
li a0, 7
li sp, 0xA0000800
li s0, 0xA0000400
JALX m
NOP
ADDIU t0, zero, 1
J done
NOP
.org 0xBFC00100
.mips16
m: ADDU a1, v0, v1
SUBU a2, v1, a0
ADDIU a0, -2
ADDIU3 a3, a0, 5
X:ADDIU a0, 0x1234
LI a1, 200
X:LI a2, 0x8001
SLL a3, a2, 4
SRL a3, v0, 0
SRA a3, v0, 3
SLT v1, v0
SLTU v1, v0
SLTI a0, 5
SLTIU v0, 200
CMP v0, v1
CMPI a1, 200
AND a3, v0
OR a3, v1
XOR a3, v1
NOT a3, v1
LI a1, 4
SLLV v1, a1
SRLV v1, a1
SRAV v0, a1
SW v0, 4(s0)
LW a1, 4(s0)
LB a2, 7(s0)
LBU a2, 7(s0)
LH a2, 6(s0)
LHU a2, 6(s0)
SB v1, 8(s0)
SH v1, 10(s0)
LW a1, 8(s0)
SWSP v0, 8
LWSP a3, 8
ADJSP -1
ADJSP 1
MULT v0, v1
MFLO a0
MFHI a1
DIVU v0, v1
MFLO a0
MFHI a1
SEB v0
ZEB v0
LI a0, 0
BEQZ a0, q
LI a1, 1
q: BNEZ a0, r
LI a1, 2
r: CMPI a1, 2
BTEQZ s
LI a1, 3
s: BTNEZ u
B u
LI a1, 4
u: JRRA
LI a1, 6
.mips32
done: BEQ zero, zero, done
NOP
