; Silinx's dsPIC33 oracle program (#10949): the multiplier: MPY, MPY.N, MAC, MSC, the squares, ED and EDAC, fractions and
; integers, signed, unsigned and mixed; MOVSAC; DIVF.
; Copyright 2026 Pedro Maló, MIT.
    watch acc CORCON
main:
    mov #0x3000, w15
    mov #0x7fff, w4
    mov #0x8000, w5
    mov #0xc001, w6
    mov #0x0123, w7
    clr CORCON                  ; signed fractions, no saturation
    mov #3, w0
modes:
    mpy w4*w5, a
    mpy.n w4*w6, b
    mac w5*w6, a
    msc w5*w7, b
    mac w6*w7, a
    mpy w5*w5, b                ; -1 by -1
    mac w5*w5, b
    mpy w4*w7, a
    mac w6*w6, a
    msc w4*w5, b
    btg CORCON, #0              ; IF: integers, then fractions again
    btsc CORCON, #0
    bra modes
    mov CORCON, w1
    mov #0x1000, w2
    add w1, w2, w1
    mov w1, CORCON              ; US: signed, unsigned, mixed, its fourth value
    dec w0, w0
    bra nn, modes
    ; ---- the distances
    clr CORCON
    mov #0x1000, w8
    mov #0x9000, w10
    mov #0x0400, w1
    mov w1, [w8]
    mov #0xff00, w2
    mov w2, [w8+2]
    mov w2, [w10]
    mov w1, [w10+2]
    mov #0x0200, w4
    ed w4*w4, a, [w8]+=2, [w10]+=2, w4
    edac w4*w4, a, [w8]-=2, [w10]-=2, w4
    edac w4*w4, a, [w8], [w10], w5
    movsac b, w13
    ; ---- a fraction divided by another
    mov #0x2000, w8
    mov #0x4000, w9
    repeat #17
    divf w8, w9                 ; 0.5
    mov #0xe123, w8
    repeat #17
    divf w8, w9
    mov #0x9000, w9
    repeat #17
    divf w8, w9
    mov #0x7000, w8
    mov #0x7000, w9
    repeat #17
    divf w8, w9                 ; 1: it overflows
done: bra done
