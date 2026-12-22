; Silinx's PIC16F877A oracle program (#5506): the special function registers written with ones: the bits each
; has; STATUS written with ones and cleared (TO, PD, DC and C kept, Z set).
; Copyright 2026 Pedro Maló, MIT.
    config 0x3f3a               ; HS; the watchdog, the brown-out reset and low-voltage programming off
    watch TRISA PIE1 PIE2 PR2 ADCON1 T1CON PIR1 PIR2
    movlw 0xff
    bsf STATUS, 5
    movwf TRISA
    movwf PIE1
    movwf PIE2
    movwf PR2
    movwf ADCON1
    bcf STATUS, 5
    movwf PIR1
    movwf PIR2
    movwf PCLATH
    movlw 0xfe                  ; (Timer1 off)
    movwf T1CON
    clrf PCLATH
    movlw 0xff
    movwf STATUS
    clrf STATUS
done: goto done
