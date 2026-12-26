; Silinx's dsPIC33 oracle program (#10949): a fifth DO loop in four, the soft trap; the stack past SPLIM, its trap.
; Copyright 2026 Pedro Maló, MIT.
    watch INTCON1 INTCON3 INTTREG CORCON SPLIM
main:
    mov #0x3000, w15
    mov #0x3100, w0
    mov w0, SPLIM
    nop
    clr w12
    clr w13
    do #0, l5
    do #0, l4
    do #0, l3
    do #0, l2
    do #0, l1
    nop
l1: nop
l2: nop
l3: nop
l4: nop
l5: nop
    mov #0x30fe, w15
    push w0
    push w0
    push w0
    nop
    mov #0x3000, w15
    bra done
__SoftTrap:
    inc w12, w12
    bclr INTCON3, #4
    retfie
__StackError:
    inc w13, w13
    bclr INTCON1, #2
    mov #0x3000, w15
    bra done
done: bra done
