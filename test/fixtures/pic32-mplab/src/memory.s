; Silinx's PIC32 oracle program (#10976): the loads and stores, the unaligned ones, LL and SC.
; Copyright 2026 Pedro Maló, MIT.
li s0, 0xA0000400
li t0, 0x81828384
li t1, 0x05060708
SW t0, 0(s0)
SW t1, 4(s0)
LW a0, 0(s0)
LB a1, 0(s0)
LBU a2, 3(s0)
LH a3, 2(s0)
LHU v0, 2(s0)
li v1, 0xAABBCCDD
LWL v1, 0(s0)
li v1, 0xAABBCCDD
LWL v1, 1(s0)
LWR v1, 1(s0)
li v1, 0xAABBCCDD
LWL v1, 6(s0)
LWR v1, 3(s0)
LWL v1, 7(s0)
LWR v1, 4(s0)
SB t1, 8(s0)
SH t1, 10(s0)
LW a0, 8(s0)
SW zero, 12(s0)
SW zero, 16(s0)
SWL t0, 14(s0)
SWR t0, 11(s0)
LW a1, 8(s0)
LW a2, 12(s0)
SWL t1, 16(s0)
SWR t1, 15(s0)
LW a1, 12(s0)
LW a2, 16(s0)
LL t2, 0(s0)
ADDIU t2, t2, 1
SC t2, 0(s0)
LW a0, 0(s0)
LL t3, 4(s0)
SW t3, 4(s0)
SC t3, 4(s0)
SC t3, 4(s0)
LW a0, 4(s0)
li s1, 0x80000400
LW a1, 0(s1)
SW t0, 0(s1)
LW a2, 0(s0)
li s2, 0x9FC00000
LW a3, 0(s2)
SYNC
done: BEQ zero, zero, done
NOP
