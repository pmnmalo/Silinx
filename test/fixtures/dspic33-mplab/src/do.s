; Silinx's dsPIC33 oracle program (#10949): DO by a literal and by a register, a count of 0, two and four loops deep, a
; REPEAT and a call inside; EDT set early in a loop, then in its last two instructions.
; Copyright 2026 Pedro Maló, MIT.
    watch CORCON DCOUNT DOSTARTL DOENDL
main:
    mov #0x3000, w15
    clr w0
    do #3, l1
    inc w0, w0
l1: add w0, #2, w1
    mov #2, w2
    do w2, l2
    inc2 w0, w0
l2: nop
    do #0, l3
    inc w0, w0
l3: inc w0, w0
    do #1, l7
    inc w3, w3
    do #1, l6
    inc w4, w4
    do #1, l5
    inc w5, w5
    do #1, l4
    inc w6, w6
l4: nop
    nop
l5: nop
    nop
l6: nop
    nop
l7: nop
    mov #0x1000, w8
    do #2, l8
    repeat #3
    mov w0, [w8++]
    call twice
    inc w0, w0
l8: nop
    do #9, l10
    inc w7, w7
    cp w7, #3
    bra ltu, l9
    bset CORCON, #11            ; EDT: this turn its last
l9: nop
    nop
    nop
l10: nop
    do #4, l11
    inc w9, w9
    nop
    bset CORCON, #11            ; EDT by the last instruction but one
l11: nop
    clr w10
    do #4, l12
    inc w10, w10
    nop
l12: bset CORCON, #11           ; and by the last
    bra done
twice:
    sl w0, w0
    return
done: bra done
