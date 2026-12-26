; Silinx's PIC16F628A oracle program (#10878): the special function registers written with ones: the bits each has.
; Copyright 2026 Pedro Maló, MIT.
    watch TRISA TRISB PIE1 PR2 VRCON PCON T1CON PIR1 CCP1CON RCSTA EEADR
    movlw 0xff
    bsf STATUS, 5
    movwf TRISA
    movwf TRISB
    movwf PIE1
    movwf PR2
    movwf PCON                  ; (OSCF 1: 4 MHz)
    movwf EEADR
    movlw 0xbf                  ; (the reference not on RA2)
    movwf VRCON
    bcf STATUS, 5
    movlw 0xff
    movwf PIR1
    movwf PCLATH
    clrf PCLATH
    movlw 0xfe                  ; (Timer1 off)
    movwf T1CON
    movlw 0xf0                  ; (the CCP module off)
    movwf CCP1CON
    movlw 0x07                  ; the receiver's flags, read-only
    movwf RCSTA
done: goto done
