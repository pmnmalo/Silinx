; Silinx's PIC16F628A oracle program (#10878): its two ports: PORTA analog after a reset, made digital by CMCON; RA5 an input
; only, RA4's 0; read-modify-writes with inputs among the pins.
; Copyright 2026 Pedro Maló, MIT.
    watch PORTA TRISA PORTB TRISB
    movlw 0xff
    movwf PORTA
    movwf PORTB
    bsf STATUS, 5
    clrf TRISA
    clrf TRISB
    bcf STATUS, 5
    movf PORTA, w               ; (the comparators' inputs read as 0)
    movwf 0x20
    movlw 0x07
    movwf CMCON
    movf PORTA, w
    movwf 0x21
    movlw 0x0f
    movwf PORTA
    movf PORTA, w
    movwf 0x22                  ; 0x0F
    movlw 0xa5
    movwf PORTB
    comf PORTB, f
    movf PORTB, w
    movwf 0x23                  ; 0x5A
    bsf STATUS, 5
    movlw 0xf0
    movwf TRISB
    bcf STATUS, 5
    bsf PORTB, 0                ; (RB7 to RB4 inputs with nothing on them)
    movf PORTB, w
    movwf 0x24                  ; 0x0B
done: goto done
