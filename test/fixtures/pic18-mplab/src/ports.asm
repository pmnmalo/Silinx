; Silinx's PIC18F452 oracle program (#10878): the ports with their latches: a read-modify-write of LATx and of PORTx with
; inputs among the pins, PORTA made digital by ADCON1, RA4's 0.
; Copyright 2026 Pedro Maló, MIT.
    watch LATA TRISA LATB TRISB PORTB LATC TRISC PORTC LATD TRISD TRISE ADCON1
    movlw 0xa5
    movwf LATB
    movwf PORTC
    clrf TRISB
    movlw 0xf0
    movwf TRISC
    movf PORTB, w
    movwf 0x00                  ; 0xA5
    btg LATB, 0
    comf PORTB, f
    movff LATB, 0x01            ; 0x5B
    bsf PORTC, 3                ; (RC7 to RC4 inputs with nothing on them)
    movff LATC, 0x02            ; 0x0D
    bsf LATC, 7
    movff PORTC, 0x03           ; 0x0D
    clrf TRISA
    movlw 0x2f
    movwf LATA
    movff PORTA, 0x04
    movlw 0x07
    movwf ADCON1
    movff PORTA, 0x05           ; 0x2F
    bsf LATA, 4
    movff PORTA, 0x06           ; 0x2F
    clrf TRISD
    movlw 0xf1
    movwf PORTD
    swapf PORTD, f
    movff LATD, 0x07            ; 0x1F
done: bra done
