; Silinx's PIC24 oracle program (#5483): the arithmetic and logic instructions, their W, literal and file-register
; forms, words and bytes, and every flag they set (C, Z, OV, N, DC). Copyright 2026 Pedro Maló, MIT.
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
    mov #0x7ffe, w1
    add w1, #1, w2                  ; 0x7fff: no flag
    add w2, #1, w3                  ; 0x8000: OV, N
    mov #0xffff, w4
    add w4, #1, w5                  ; 0: C, Z, DC
    addc w1, w2, w6
    sub w1, w2, w7                  ; borrow
    subb w7, #3, w8
    subr w1, #4, w9
    subbr w1, w2, w10
    sub w3, #1, w11                 ; 0x8000 - 1: OV
    and w1, #7, w12
    ior w1, #7, w12
    xor w1, w2, w12
    and #0x30f, w12
    ior #0x100, w12
    xor #0x3ff, w12
    com w12, w12
    neg w12, w13
    neg w13, w13
    inc w13, w13
    inc2 w13, w13
    dec w13, w13
    dec2 w13, w13
    clr w14
    setm w14
    add #1023, w14
    sub #10, w14
    addc #5, w14
    subb #10, w14
    mov.b #0x7f, w0
    add.b w0, #1, w0                ; 0x80: OV, N on the byte
    sub.b w0, #31, w0
    mov.b #0x19, w0
    add.b w0, #9, w0                ; 0x22, DC
    daw.b w0                        ; 0x28
    se w0, w1
    mov #0xff80, w2
    se w2, w3
    ze w3, w4
    mov #0x89, w0
    mov w0, v
    add v                           ; v += WREG
    add v, WREG
    sub v
    subr v, WREG
    addc v
    subb v
    subbr v
    and v
    ior v, WREG
    xor v
    inc v
    dec.b v
    inc2 v, WREG
    dec2 v
    neg v
    com v, WREG
    clr.b v
    setm v
    cp w2, w3
    cp w2, #5
    cpb w2, w3
    cpb w2, #31
    cp0 w0
    cp v
    cp0.b v
    cp.b w1, w2
_done:
    bra _done
