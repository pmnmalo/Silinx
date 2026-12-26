; Silinx's dsPIC33 oracle program (#10949): the dsPIC33E's own instructions: CALL.L, GOTO.L, the computed branches, CPSxx
; and CPBxx, MOVPAG, MULW, REPEAT by a whole register; the stack frame's SFA through calls.
; Copyright 2026 Pedro Maló, MIT.
    watch CORCON DSRPAG DSWPAG TBLPAG
main:
    mov #0x3000, w15
    mov #0x1234, w14
    mov #5, w1
    mov #0xfffb, w2             ; -5
    cpseq w1, w1
    clr w1
    cpsne w1, w1
    nop
    cpsgt w1, w2                ; signed
    clr w1
    cpslt w1, w2
    nop
    cpseq.b w1, w1              ; over two words
    call bad
    cpbeq w1, w1, l1
    call bad
l1: cpbne w1, w2, l2
    call bad
l2: cpbgt w1, w2, l3
    call bad
l3: cpblt w1, w2, l4
    cpblt.b w2, w1, l4
    call bad
l4: mulw.ss w1, w2, w4
    mulw.uu w1, w2, w6
    mulw.su w2, w1, w8
    mulw.us w1, w2, w10
    mulw.uu w2, #31, w12
    movpag #0x201, DSRPAG
    movpag #0x155, DSWPAG
    movpag #0x7f, TBLPAG
    mov #0xffff, w0
    movpag w0, DSRPAG
    movpag w0, DSWPAG
    movpag w0, TBLPAG
    movpag #1, DSRPAG
    movpag #1, DSWPAG
    movpag #0, TBLPAG
    mov #psub, w4
    clr w5
    lnk #6                      ; SFA
    call.l w4
    mov #psub, w0
    call w0
    call sub
    rcall sub
    mov #(sub-l5)/2, w0
    rcall w0
l5: ulnk
    mov #far, w6
    clr w7
    goto.l w6
back:
    mov #next, w0
    goto w0
    nop
next:
    mov #2, w0
    bra w0
    nop
    nop
    mov #0x0123, w0
    clr w3
    repeat w0
    inc w3, w3
    bra done
sub:
    lnk #2
    ulnk
    return
psub:
    retlw #0x55, w3
far:
    inc w3, w3
    bra back
bad:
    reset
done: bra done
