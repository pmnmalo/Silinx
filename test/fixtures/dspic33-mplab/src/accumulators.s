; Silinx's dsPIC33 oracle program (#10949): the accumulators loaded, added, subtracted, negated, shifted and stored, in
; each saturation mode (CORCON's SATA, SATB, ACCSAT, SATDW) and both roundings; the branches on their flags.
; Copyright 2026 Pedro Maló, MIT.
    watch acc CORCON
main:
    mov #0x1000, w15
    mov #0x7fff, w0
    mov #0x8000, w1
    mov #0x1234, w2
    clr CORCON                  ; no saturation, SATDW off, rounding to the even
    clr a
    clr b
    lac w0, a
    lac w1, #3, b               ; right by 3
    lac w2, #-4, a              ; left by 4: into the guard bits
    add a                       ; A + B
    sub b                       ; B - A
    neg a
    add w0, #1, b
    add w2, a
    sac a, w3
    sac a, #4, w4
    sac.r b, w5
    sac.r b, #-2, w6
    sftac a, #5
    sftac b, #-7
    mov #3, w7
    sftac a, w7
    mov #0xfff0, w7             ; -16
    sftac b, w7
    ; ---- a half exactly: to the even, then conventional
    mov #0x8000, w8
    clr a
    mov w8, ACCAL
    mov #5, w9
    mov w9, ACCAH
    sac.r a, w10                ; 6
    mov #4, w9
    mov w9, ACCAH
    sac.r a, w10                ; 4
    bset CORCON, #1             ; RND
    sac.r a, w10                ; 5
    ; ---- past the 32 bits, then past the 40
    clr a
    lac w0, a
    add w0, a                   ; OA
    bra oa, l1
    nop
l1: sac a, w11                  ; the bits as they are
    bset CORCON, #5             ; SATDW
    sac a, w11                  ; 0x7FFF
    mov #0x7f, w12
    mov w12, ACCAU
    add w0, #-1, a              ; past bit 39: SA
    bra sa, l2
    nop
l2: clr a                       ; OA and SA cleared
    ; ---- to 1.31
    mov #0x00e0, w12            ; SATA, SATB, SATDW
    mov w12, CORCON
    lac w0, a
    add w0, a
    lac w1, b
    add w1, b
    bra ob, bad
    bra sb, l3
bad: nop
l3: sub b
    neg b
    ; ---- to 9.31
    bset CORCON, #4             ; ACCSAT
    clr a
    clr b
    lac w0, a
    add w0, a
    mov #0x7f, w12
    mov w12, ACCAU
    add w0, #-1, a
    mov #0xff80, w12
    mov w12, ACCBU
    add w1, #-1, b
    neg b
    bclr SR, #10                ; SAB: SA and SB cleared
    bra sa, done
    ; ---- a product straight to an accumulator
    clr a
    clr b
    mul.ss w0, w1, a
    mul.uu w0, w1, b
    mul.su w1, w0, a
    mul.us w1, w1, b
    mul.uu w2, #31, a
    mul.su w1, #31, b
    bset CORCON, #0             ; IF: integers
    mul.ss w1, w1, a
    mul.uu w1, w1, b
done: bra done
