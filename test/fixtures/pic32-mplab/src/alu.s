; Silinx's PIC32 oracle program (#10976): arithmetic, logic, shifts, comparisons and the bit fields' instructions.
; Copyright 2026 Pedro Maló, MIT.
li t0, 0x7FFFFFFF
li t1, 0x80000000
li t2, 0x12345678
li t3, 0xFFFFFFFE
ADDU s0, t0, t0
ADDIU s1, t1, -1
SUBU s2, zero, t2
SUBU s3, t1, t0
ADD s4, t2, t3
SUB s5, t2, t3
ADDI s6, t2, -8
AND a0, t2, t3
OR a1, t2, t1
XOR a2, t2, t3
NOR a3, t2, t1
ANDI v0, t3, 0xF0F0
ORI v1, t1, 0xF0F0
XORI t4, t3, 0xFFFF
SLT s0, t1, t0
SLTU s1, t1, t0
SLTI s2, t1, -1
SLTIU s3, t0, -1
SLTIU s4, t3, -1
SLL s0, t2, 4
SRL s1, t1, 31
SRA s2, t1, 31
ROTR s3, t2, 8
li t5, 36
SLLV s4, t2, t5
SRLV s5, t1, t5
SRAV s6, t1, t5
ROTRV s7, t2, t5
MOVZ a0, t2, zero
MOVZ a1, t2, t2
MOVN a2, t2, t2
MOVN a3, t2, zero
EXT t6, t2, 0, 32
EXT t7, t2, 4, 8
EXT t8, t1, 31, 1
INS t6, t3, 8, 16
INS t7, t2, 0, 32
INS t8, t2, 28, 4
CLZ v0, t2
CLZ v1, zero
CLO v0, t3
CLO v1, t0
li t9, 0x00008180
SEB v0, t9
SEH v1, t9
WSBH v0, t2
RDHWR a0, 1
RDHWR a1, 2
RDHWR a2, 3
ADDIU zero, zero, 5
ADDU s0, zero, zero
done: BEQ zero, zero, done
NOP
