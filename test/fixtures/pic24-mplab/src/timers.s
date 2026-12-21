; Silinx's PIC24 oracle program (#5483, #5481): the timers. Timer1 with a prescaler and its period's flag; Timer2 and
; Timer3 as one 32-bit timer (T32), its period PR3:PR2 and Timer3's flag; TMR3HLD's read of the upper half. Copyright
; 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .text
    .global _main
    .global _done
_main:
    clr TMR1
    mov #3, w0
    mov w0, PR1
    bclr IFS0, #3
    mov #0x8010, w0                 ; TON, Fcy / 8
    mov w0, T1CON
1:  btss IFS0, #3
    bra 1b
    mov TMR1, w1
    clr T1CON
    clr TMR2
    clr TMR3
    mov #40, w0
    mov w0, PR2
    clr PR3
    bclr IFS0, #8                   ; T3IF
    mov #0x8008, w0                 ; TON, T32, Fcy / 1
    mov w0, T2CON
    nop
    nop
    mov TMR2, w2
    mov TMR3HLD, w3
2:  btss IFS0, #8
    bra 2b
    mov TMR2, w4
    clr T2CON
_done:
    bra _done
