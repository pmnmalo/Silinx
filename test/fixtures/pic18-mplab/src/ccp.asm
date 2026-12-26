; Silinx's PIC18F452 oracle program (#10878): CCP1's compare with Timer1, its pin set at the match, then the special event
; that clears the timer; CCP2's PWM on RC1.
; Copyright 2026 Pedro Maló, MIT.
    watch CCP1CON CCP2CON PIR1 PIR2 CCPR2H PORTC T1CON
    bcf TRISC, 2
    bcf TRISC, 1
    clrf TMR1H
    clrf TMR1L
    clrf CCPR1H
    movlw 12
    movwf CCPR1L
    movlw 0x08                  ; the pin set at a match
    movwf CCP1CON
    movlw 0x01
    movwf T1CON
l1: btfss PIR1, 2
    bra l1
    clrf CCP1CON
    clrf T1CON
    bcf PIR1, 2
    clrf TMR1H
    clrf TMR1L
    movlw 0x0b                  ; the special event
    movwf CCP1CON
    bsf T1CON, 0
l2: btfss PIR1, 2
    bra l2
    clrf T1CON
    movff TMR1L, 0x00
    clrf CCP1CON
    movlw 9
    movwf PR2
    movlw 4
    movwf CCPR2L
    movlw 0x0c
    movwf CCP2CON
    bsf T2CON, 2
    movlw 12
    movwf 0x01
l3: decfsz 0x01, f
    bra l3
    clrf CCP2CON
    clrf T2CON
done: bra done
