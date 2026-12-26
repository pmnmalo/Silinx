; Silinx's PIC32 oracle program (#10976): SWL, SWR, LWL and LWR at each alignment.
; Copyright 2026 Pedro Maló, MIT.
li s0, 0xA0000400
li t0, 0x81828384
li t1, 0x11223344
SW t1, 4(s0)
SW t1, 0(s0)
SWL t0, 0(s0)
LW a0, 0(s0)
SW t1, 0(s0)
SWL t0, 1(s0)
LW a1, 0(s0)
SW t1, 0(s0)
SWL t0, 2(s0)
LW a2, 0(s0)
SW t1, 0(s0)
SWL t0, 3(s0)
LW a3, 0(s0)
SW t1, 0(s0)
SWR t0, 0(s0)
LW a0, 0(s0)
SW t1, 0(s0)
SWR t0, 1(s0)
LW a1, 0(s0)
SW t1, 0(s0)
SWR t0, 2(s0)
LW a2, 0(s0)
SW t1, 0(s0)
SWR t0, 3(s0)
LW a3, 0(s0)
SW t0, 0(s0)
ADDU v0, t1, zero
LWL v0, 0(s0)
ADDU v0, t1, zero
LWL v0, 1(s0)
ADDU v0, t1, zero
LWL v0, 2(s0)
ADDU v0, t1, zero
LWL v0, 3(s0)
ADDU v0, t1, zero
LWR v0, 0(s0)
ADDU v0, t1, zero
LWR v0, 1(s0)
ADDU v0, t1, zero
LWR v0, 2(s0)
ADDU v0, t1, zero
LWR v0, 3(s0)
done: BEQ zero, zero, done
NOP
