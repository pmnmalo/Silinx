; Silinx's dsPIC33 oracle program (#10949): the math error trap of a division by 0, a REPEATed one's: DIV.U, DIV.SD, DIVF.
; Copyright 2026 Pedro Maló, MIT.
    watch INTCON1 INTTREG
main:
    mov #0x3000, w15
    clr w11
    clr w3
    mov #100, w2
    repeat #17
    div.u w2, w3
    nop
    repeat #17
    div.sd w4, w3
    nop
    repeat #17
    divf w2, w3
    nop
    bra done
__MathError:
    inc w11, w11
    bclr INTCON1, #4
    bclr INTCON1, #6
    retfie
done: bra done
