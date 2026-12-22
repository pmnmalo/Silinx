; Silinx's PIC16F877A oracle program (#5506): the ports: TRIS and the latches, read-modify-writes with
; inputs among the pins, PORTA made digital by ADCON1, RA4's 0.
; Copyright 2026 Pedro Maló, MIT.
    config 0x3f3a               ; HS; the watchdog, the brown-out reset and low-voltage programming off
    watch PORTA TRISA PORTB TRISB PORTC TRISC PORTD ADCON1
    movlw 0xa5
    movwf PORTB
    movwf PORTC
    bsf STATUS, 5
    clrf TRISB
    movlw 0xf0
    movwf TRISC
    movlw 0x06
    movwf ADCON1
    clrf TRISA
    clrf TRISD
    bcf STATUS, 5
    movf PORTB, w
    movwf 0x20                  ; 0xA5
    comf PORTB, f
    bsf PORTC, 3                ; (RC7 to RC4 inputs with nothing on them)
    movf PORTC, w
    movwf 0x21                  ; 0x0D
    movlw 0x2f
    movwf PORTA
    movf PORTA, w
    movwf 0x22                  ; 0x2F
    movlw 0xf1
    movwf PORTD
    swapf PORTD, f              ; 0x1F
    movf PORTB, w
    movwf 0x23                  ; 0x5A
done: goto done
