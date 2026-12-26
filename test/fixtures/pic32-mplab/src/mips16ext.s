; Silinx's PIC32 oracle program (#10976): MIPS16e: SAVE and RESTORE, the moves, the PC's and SP's forms, the extended ones, the compact jumps.
; Copyright 2026 Pedro Maló, MIT.
li sp, 0xA0000800
li s0, 0xA0000400
li s1, 0x11112222
li v0, 0x80000234
li t0, 0x55AA1234
SW t0, 0x104(s0)
JALX m
NOP
ADDIU t2, zero, 1
J done
NOP
.org 0xBFC00100
.mips16
m: .half 0x64F2      ; SAVE 16, ra, s0, s1
.half 0x6748         ; MOVE v0, t0
.half 0x652A         ; MOVE t1, v0
.half 0x0A01         ; ADDIU v0, pc, 4
.half 0xB301         ; LW v1, 4(pc)
.half 0x0402         ; ADDIU a0, sp, 8
.half 0xF100, 0x98A4 ; LW a1, 0x104(s0)
.half 0xF500, 0x3640 ; SLL a2, v0, 20
LI s0, 1
LI s1, 2
JAL f
NOP
NOP
.half 0x6472         ; RESTORE 16, ra, s0, s1
JRCRA
NOP
f: LI a3, 9
JRCRA
.mips32
done: BEQ zero, zero, done
NOP
