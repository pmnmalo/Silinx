; Silinx's PIC32 oracle program (#10976): coprocessor 0: each register's writable bits, EI and DI, the shadow set.
; Copyright 2026 Pedro Maló, MIT.
MFC0 s0, Status
MFC0 s1, Config
MFC0 s2, Config1
MFC0 s3, Config2
MFC0 s4, Config3
MFC0 s5, PRId
MFC0 s6, Debug
MFC0 s7, SRSCtl
li t0, 0x9D000000
MTC0 t0, EBase
MFC0 t1, EBase
li t0, 0x00400000
MTC0 t0, Status
MFC0 t1, Status
li t0, 0x9D001000
MTC0 t0, EBase
MFC0 t1, EBase
li t0, 0xFFFFFFFF
MTC0 t0, EBase
MFC0 t1, EBase
MTC0 t0, IntCtl
MFC0 t1, IntCtl
MTC0 zero, IntCtl
MTC0 t0, SRSMap
MFC0 t1, SRSMap
MTC0 t0, EPC
MTC0 t0, ErrorEPC
MTC0 t0, DEPC
MTC0 t0, DeSave
MFC0 t2, DeSave
MTC0 t0, HWREna
MFC0 t1, HWREna
MTC0 t0, BadVAddr
MFC0 t1, BadVAddr
MTC0 t0, Config
MFC0 t1, Config
li t0, 0x08800300
MTC0 t0, Cause
MFC0 t1, Cause
MTC0 zero, Cause
MFC0 t1, Cause
EI t3
DI t4
EI zero
DI zero
li t0, 0x40
MTC0 t0, SRSCtl
MFC0 t1, SRSCtl
li t2, 0x1234
WRPGPR t5, t2
RDPGPR t6, t5
ADDU t7, t5, zero
MTC0 zero, SRSCtl
RDPGPR t6, t2
li t0, 0x1000
MTC0 t0, SRSCtl
MFC0 t1, SRSCtl
done: BEQ zero, zero, done
NOP
