; Silinx's dsPIC33 oracle program (#10949): DIVF with W1, where it keeps its remainder, as its divisor: the manual does
; not say what it gives.
; Copyright 2026 Pedro Maló, MIT.
main:
    mov #0x3000, w15
    mov #0x2000, w8
    mov #0x4000, w1
    repeat #17
    divf w8, w1
done: bra done
