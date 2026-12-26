; Silinx's PIC32 oracle program (#10976): Status's writable bits.
; Copyright 2026 Pedro Maló, MIT.
li t0, 0x00400000
MTC0 t0, Status
li t0, 0x0040FF00
MTC0 t0, Status
MFC0 t1, Status
li t0, 0x08400000
MTC0 t0, Status
MFC0 t1, Status
li t0, 0x02400000
MTC0 t0, Status
MFC0 t1, Status
li t0, 0x10400000
MTC0 t0, Status
MFC0 t1, Status
li t0, 0x00580000
MTC0 t0, Status
MFC0 t1, Status
li t0, 0x00400002
MTC0 t0, Status
MFC0 t1, Status
li t0, 0x00400000
MTC0 t0, Status
MFC0 t1, Status
done: BEQ zero, zero, done
NOP
