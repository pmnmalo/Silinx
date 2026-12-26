; Silinx's dsPIC33 oracle program (#10949): the traps, each with its cause in INTCON1: a word at an odd address read and
; written, SFTAC by 17, an accumulator's overflow (OVATE) and its 40 bits' (COVTE). Each handler counts and clears its cause.
; Copyright 2026 Pedro Maló, MIT.
    watch INTCON1 INTCON3 INTTREG CORCON
main:
    mov #0x3000, w15
    clr CORCON
    clr a
    clr b
    clr w10
    clr w11
    mov #0x1001, w1
    mov [w1], w2
    nop
    mov w0, [w1]
    nop
    mov #17, w4
    sftac a, w4
    nop
    bset INTCON1, #10           ; OVATE
    mov #0x7fff, w5
    lac w5, a
    add w5, a
    nop
    clr a
    bclr INTCON1, #10
    bset INTCON1, #8            ; COVTE
    mov #0x7f, w6
    mov w6, ACCAU
    lac w5, b
    lac w5, #-7, a
    add w5, #-8, a
    add w5, #-8, a
    nop
    bclr INTCON1, #8
    clr a
    bra done
__AddressError:
    inc w10, w10
    bclr INTCON1, #3
    retfie
__MathError:
    inc w11, w11
    mov INTCON1, w0
    mov #0x0710, w9
    and w0, w9, w9
    bclr INTCON1, #4
    bclr INTCON1, #6
    bclr INTCON1, #7
    bclr INTCON1, #11
    bclr INTCON1, #12
    bclr INTCON1, #13
    bclr INTCON1, #14
    clr a
    retfie
done: bra done
