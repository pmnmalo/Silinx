; Silinx's PIC16F628A oracle program (#10878): CCP1's PWM on RB3: a period of 10 cycles, 3 of them high, then 6: the pin
; read back; Timer2 and TMR2IF.
; Copyright 2026 Pedro Maló, MIT.
    watch TMR2 T2CON PIR1 CCPR1L CCPR1H CCP1CON PORTB
    bsf STATUS, 5
    bcf TRISB, 3
    movlw 9
    movwf PR2
    bcf STATUS, 5
    movlw 3
    movwf CCPR1L
    movlw 0x0c
    movwf CCP1CON
    bsf T2CON, 2
    movlw 6
    movwf 0x20
one: decfsz 0x20, f
    goto one
    movlw 6
    movwf CCPR1L
    movlw 12
    movwf 0x20
two: decfsz 0x20, f
    goto two
    btfsc PIR1, 1
    bsf 0x21, 0
    bcf T2CON, 2
    clrf CCP1CON
done: goto done
