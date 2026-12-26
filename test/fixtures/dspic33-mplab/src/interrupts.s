; Silinx's dsPIC33 oracle program (#10949): Timer1's interrupt out of a stack frame (SFA pushed and had back), in a DO
; loop and in a REPEAT, held by DISI, by the CPU's priority and by GIE; CORCON's VAR.
; Copyright 2026 Pedro Maló, MIT.
    watch CORCON TMR1 IFS0 INTTREG DISICNT
main:
    mov #0x3000, w15
    clr w5
    clr TMR1
    mov #30, w0
    mov w0, PR1
    bclr IFS0, #3
    bset IEC0, #3
    bset INTCON2, #15           ; GIE
    mov #0x8000, w0
    mov w0, T1CON
    lnk #4
l1: cp w5, #1
    bra ltu, l1
    ulnk
    do #7, l2
    inc w6, w6
l2: nop
    repeat #60
    inc w7, w7
    bclr T1CON, #15
    bclr IFS0, #3
    disi #4
    bset IFS0, #3
    nop
    nop
    nop
    nop
    nop
    nop
    mov #0x00a0, w0             ; the CPU at 5
    mov w0, SR
    bset IFS0, #3
    nop
    nop
    clr SR
    nop
    nop
    bclr INTCON2, #15
    bset IFS0, #3
    nop
    nop
    bset CORCON, #15            ; VAR
    bset INTCON2, #15
    nop
    nop
    bra done
__T1Interrupt:
    inc w5, w5
    bclr IFS0, #3
    retfie
done: bra done
