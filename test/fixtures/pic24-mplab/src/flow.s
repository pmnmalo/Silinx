; Silinx's PIC24 oracle program (#5483): every branch condition after compares that set each flag (one bit of W3-W6 a
; branch taken), the compare-and-skips, CALL, RCALL, GOTO and their computed forms, BRA Wn, RETLW and RETURN.
; Copyright 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .macro conds w
    bra ov, 0f
    bset \w, #0
0:  bra c, 0f
    bset \w, #1
0:  bra geu, 0f
    bset \w, #2
0:  bra z, 0f
    bset \w, #3
0:  bra n, 0f
    bset \w, #4
0:  bra le, 0f
    bset \w, #5
0:  bra lt, 0f
    bset \w, #6
0:  bra leu, 0f
    bset \w, #7
0:  bra nov, 0f
    bset \w, #8
0:  bra nc, 0f
    bset \w, #9
0:  bra ltu, 0f
    bset \w, #10
0:  bra nz, 0f
    bset \w, #11
0:  bra nn, 0f
    bset \w, #12
0:  bra gt, 0f
    bset \w, #13
0:  bra ge, 0f
    bset \w, #14
0:  bra gtu, 0f
    bset \w, #15
0:
    .endm
    .text
    .global _main
    .global _done
_main:
    clr w3
    clr w4
    clr w5
    clr w6
    mov #7, w1
    cp w1, #7                       ; equal
    conds w3
    mov #5, w1
    mov #9, w2
    cp w1, w2                       ; less, a borrow
    conds w4
    mov #0x8000, w1
    cp w1, #1                       ; an overflow
    conds w5
    mov #0xffff, w1
    cp w1, #1                       ; unsigned greater, negative
    conds w6
    clr w0
    mov #5, w1
1:  inc w0, w0
    dec w1, w1
    bra nz, 1b
    mov #3, w1
    mov #4, w2
    clr w7
    cpseq w1, w2
    inc w7, w7
    cpsne w1, w2
    inc w7, w7
    cpsgt w2, w1
    goto 2f
    inc w7, w7
2:  cpslt w2, w1
    inc w7, w7
    clr w8
    call sub
    rcall sub
    mov #handle(sub), w9
    call w9
    mov #1, w9
    rcall w9                        ; relative: PC + 2 + 2 * 1, the routine after the BRA
    bra 4f
    inc w8, w8
    return
4:
    mov #handle(far), w9
    goto w9
    inc w8, w8                      ; jumped over
far:
    mov #2, w10
    bra w10                         ; PC + 2 + 2 * 2
    inc w8, w8
    inc w8, w8
    inc w8, w8
    rcall get
_done:
    bra _done
sub:
    inc w8, w8
    return
get:
    retlw #1023, w11
