; Silinx's PIC24 oracle program (#5483): the multiplications (signed and unsigned, by a register and a literal, of a
; file register), the divisions under REPEAT (16 and 32 bits, signed and unsigned), and REPEAT of other instructions.
; Copyright 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .bss
v:  .space 2
buf: .space 16
    .text
    .global _main
    .global _done
_main:
    mov #300, w2
    mov #-7, w3
    mul.ss w2, w3, w4
    mul.su w2, w3, w6
    mul.us w2, w3, w8
    mul.uu w2, w3, w10
    mul.uu w2, #31, w4
    mul.su w2, #5, w6
    mov #13, w0
    mov w0, v
    mov #-9, w0
    mul v                           ; W3:W2 = WREG * v
    mul.b v
    mov #-1000, w4
    mov #7, w5
    repeat #17
    div.s w4, w5
    mov #50000, w6
    repeat #17
    div.u w6, w5
    mov #0x86a0, w6                 ; 100000
    mov #0x0001, w7
    mov #300, w8
    repeat #17
    div.ud w6, w8
    mov #0x7960, w6                 ; -100000
    mov #0xfffe, w7
    repeat #17
    div.sd w6, w8
    mov #-300, w8
    repeat #17
    div.sw w4, w8
    repeat #17
    div.uw w6, w5
    clr w9
    repeat #4
    inc w9, w9
    mov #buf, w1
    mov #0xa5, w0
    repeat #7
    mov w0, [w1++]
    mov #3, w11
    clr w12
    repeat w11
    add w12, #3, w12
_done:
    bra _done
