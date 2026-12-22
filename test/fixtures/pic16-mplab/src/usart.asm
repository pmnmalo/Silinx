; Silinx's PIC16F877A oracle program (#5506): the USART's transmitter: TXIF and TRMT through two words, back to
; back, at Fosc / 16 (4 cycles a bit). Nothing is received: a simulator's pins have no line on them.
; Copyright 2026 Pedro Maló, MIT.
    config 0x3f3a               ; HS; the watchdog, the brown-out reset and low-voltage programming off
    watch PIR1 TXSTA RCSTA SPBRG
    clrf 0x20
    bsf STATUS, 5
    clrf SPBRG
    movlw 0x24                  ; TXEN, BRGH
    movwf TXSTA
    bcf STATUS, 5
    movlw 0x80                  ; SPEN
    movwf RCSTA
    movlw 0x41
    movwf TXREG
    nop
    nop
empty: btfss PIR1, 4            ; TXIF
    goto empty
    movlw 0x42
    movwf TXREG
    bsf STATUS, 5
sent: btfss TXSTA, 1            ; TRMT
    goto sent
    bcf TXSTA, 5
    bcf STATUS, 5
    incf 0x20, f
done: goto done
