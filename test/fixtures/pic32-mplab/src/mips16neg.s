; Silinx's PIC32 oracle program (#10976): MIPS16e's NEG and NOT: which register is written.
; Copyright 2026 Pedro Maló, MIT.
li v0, 5
li a3, 9
JALX m
NOP
J done
NOP
.org 0xBFC00100
.mips16
m: NEG a3, v0
NOT a3, v0
NOP
JRRA
NOP
.mips32
done: BEQ zero, zero, done
NOP
