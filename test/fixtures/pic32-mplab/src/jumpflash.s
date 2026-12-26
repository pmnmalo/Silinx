; Silinx's PIC32 oracle program (#10976): jumps in the program flash.
; Copyright 2026 Pedro Maló, MIT.
li t0, 0x9D001000
JR t0
NOP
done: BEQ zero, zero, done
NOP
.org 0x9D001000
J x
ADDIU s0, s0, 1
NOP
x: BEQ zero, zero, y
ADDIU s0, s0, 2
NOP
y: li t0, 0xBFC00010
JR t0
ADDIU s0, s0, 4
