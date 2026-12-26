; Silinx's PIC32 oracle program (#10976): the likely branches with a link, not taken: the link, the slot skipped.
; Copyright 2026 Pedro Maló, MIT.
li t0, 1
li t1, -1
BLTZALL t0, i
ADDIU s1, s1, 1
NOP
BGEZALL t1, i
ADDIU s1, s1, 1
NOP
i: NOP
done: BEQ zero, zero, done
NOP
