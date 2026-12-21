; Silinx's PIC24 oracle program (#5483): the shifts and rotations, by one and by many bits, words and bytes, the
; file-register forms, and the bit searches. Copyright 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .bss
v:  .space 2
    .text
    .global _main
    .global _done
_main:
    mov #0x8421, w0
    sl w0, w1
    lsr w0, w2
    asr w0, w3
    rlc w0, w4
    rlc w4, w4
    rlnc w0, w5
    rrc w0, w6
    rrc w6, w6
    rrnc w0, w7
    lsr.b w0, w8
    rrc.b w0, w9
    sl w0, #4, w8
    lsr w0, #3, w9
    asr w0, #15, w10
    asr w0, #1, w10
    mov #5, w11
    sl w0, w11, w12
    lsr w0, w11, w13
    asr w0, w11, w14
    mov #16, w11
    sl w0, w11, w12                 ; a shift by 16 or more
    mov #0x0f00, w2
    fbcl w2, w3
    ff1l w2, w4
    ff1r w2, w5
    mov #0xf000, w2
    fbcl w2, w3
    clr w6
    ff1l w6, w7                     ; none found: C
    ff1r w6, w7
    swap w0
    swap.b w0
    mov w0, v
    sl v
    lsr v, WREG
    asr v
    rlc v
    rlnc v, WREG
    rrc v
    rrnc v
_done:
    bra _done
