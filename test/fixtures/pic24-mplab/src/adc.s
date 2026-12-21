; Silinx's PIC24 oracle program (#5483, #5481): the A/D converter, sampled and converted by hand (SAMP cleared by the
; program) on AN5 (RB5, the board's potentiometer: no voltage here), DONE followed, the result read. Copyright 2026
; Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .text
    .global _main
    .global _done
_main:
    mov #0x0400, w0                 ; 12-bit (MODE12)
    mov w0, AD1CON1
    clr AD1CON2
    mov #0x0002, w0                 ; Tad = 3 Tcy
    mov w0, AD1CON3
    mov #5, w0
    mov w0, AD1CHS
    bset ANSB, #5
    bset AD1CON1, #15               ; ADON
    bset AD1CON1, #1                ; SAMP
    nop
    nop
    nop
    bclr AD1CON1, #1                ; convert
1:  btss AD1CON1, #0                ; DONE
    bra 1b
    mov ADC1BUF0, w1
    mov AD1CON1, w2
    clr AD1CON1
_done:
    bra _done
