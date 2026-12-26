; Silinx's PIC32 oracle program (#10976): branches, their delay slots, the likely ones, the calls.
; Copyright 2026 Pedro Maló, MIT.
li t0, 1
li t1, -1
BEQ t0, t0, a
ADDIU s0, s0, 1
ADDIU s1, s1, 1
a: BNE t0, t0, b
ADDIU s0, s0, 1
ADDIU s2, s2, 1
b: BEQL t0, t1, c
ADDIU s1, s1, 1
BEQL t0, t0, c
ADDIU s0, s0, 1
NOP
c: BNEL t0, t0, d
ADDIU s1, s1, 1
BLEZ t1, d
ADDIU s0, s0, 1
NOP
d: BGTZ t1, e
ADDIU s0, s0, 1
BLEZL t0, e
ADDIU s1, s1, 1
BGTZL t0, e
ADDIU s0, s0, 1
NOP
e: BLTZ t1, f
NOP
NOP
f: BGEZ t1, g
NOP
BLTZL t0, g
ADDIU s1, s1, 1
BGEZL zero, g
ADDIU s0, s0, 1
NOP
g: BLTZAL t0, h
ADDIU s0, s0, 1
BGEZAL t0, h
ADDU a0, ra, zero
NOP
h: BGEZALL t0, i
ADDU a1, ra, zero
NOP
i: JAL sub
ADDIU a2, zero, 3
li t9, sub
JALR s7, t9
ADDIU a2, zero, 4
J over
ADDIU a3, zero, 9
NOP
sub: ADDU v0, a2, a2
BEQ a2, zero, sub
ADDU v1, ra, zero
SLTI t2, a2, 4
BEQ t2, zero, two
NOP
JR ra
ADDIU v0, v0, 1
two: JR s7
ADDIU v0, v0, 2
over: li t0, 3
loop: ADDIU t0, t0, -1
BNE t0, zero, loop
ADDIU t1, t1, 2
done: BEQ zero, zero, done
NOP
