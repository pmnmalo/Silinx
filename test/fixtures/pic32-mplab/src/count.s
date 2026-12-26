; Silinx's PIC32 oracle program (#10976): Count, Compare and the multiplier's time.
; Copyright 2026 Pedro Maló, MIT.
watch Count
MTC0 zero, Count
MFC0 t0, Count
MFC0 t0, Count
NOP
MFC0 t0, Count
li t1, 0x1000
MTC0 t1, Count
MFC0 t0, Count
li t2, 0x12345678
MULT t2, t2
MFLO t3
MFC0 t0, Count
DIV t2, t1
MFLO t3
MFC0 t0, Count
li t1, 0x08000000
MTC0 t1, Cause
MFC0 t0, Count
NOP
NOP
MFC0 t0, Count
MTC0 zero, Cause
MTC0 zero, Count
li t1, 10
MTC0 t1, Compare
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
NOP
MFC0 t2, Cause
MTC0 t1, Compare
MFC0 t2, Cause
done: BEQ zero, zero, done
NOP
