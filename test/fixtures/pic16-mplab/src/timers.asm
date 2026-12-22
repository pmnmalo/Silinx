; Silinx's PIC16F877A oracle program (#5506): Timer0 with a prescaler and without, the cycles after a write to
; TMR0; Timer1 by 2; Timer2 with its prescaler, period and postscaler. Each overflow counted in 0x20.
; Copyright 2026 Pedro Maló, MIT.
    config 0x3f3a               ; HS; the watchdog, the brown-out reset and low-voltage programming off
    watch TMR0 OPTION_REG TMR1L TMR1H T1CON TMR2 T2CON PIR1
    clrf 0x20
    bsf STATUS, 5
    movlw 0xd0                  ; Fosc / 4, the prescaler Timer0's, 1:2
    movwf OPTION_REG
    movlw 5
    movwf PR2
    bcf STATUS, 5
    movlw 0xfc
    movwf TMR0
over0: btfss INTCON, 2
    goto over0
    bcf INTCON, 2
    incf 0x20, f
    bsf STATUS, 5
    movlw 0xd8                  ; the prescaler the watchdog's
    movwf OPTION_REG
    bcf STATUS, 5
    movlw 0xf8
    movwf TMR0
    nop
    nop
    nop
again: btfss INTCON, 2
    goto again
    bcf INTCON, 2
    incf 0x20, f
    movlw 0xff
    movwf TMR1H
    movlw 0xf6
    movwf TMR1L
    movlw 0x11                  ; on, 1:2
    movwf T1CON
over1: btfss PIR1, 0
    goto over1
    clrf T1CON
    incf 0x20, f
    movlw 0x0d                  ; on, 1:4, the postscaler 1:2
    movwf T2CON
over2: btfss PIR1, 1
    goto over2
    clrf T2CON
    incf 0x20, f
done: goto done
