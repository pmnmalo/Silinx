; Silinx's PIC18F452 oracle program (#10878): the USART's transmitter: TXIF and TRMT through two words, back to back, at
; Fosc / 16. Nothing is received: a simulator's pins have no line on them.
; Copyright 2026 Pedro Maló, MIT.
    watch PIR1 TXSTA RCSTA SPBRG
    clrf SPBRG
    bcf TRISC, 6
    movlw 0x24                  ; TXEN, BRGH
    movwf TXSTA
    movlw 0x80                  ; SPEN
    movwf RCSTA
    movlw 0x41
    movwf TXREG
    nop
    nop
l1: btfss PIR1, 4               ; TXIF
    bra l1
    movlw 0x42
    movwf TXREG
l2: btfss TXSTA, 1              ; TRMT
    bra l2
    bcf TXSTA, 5
    incf 0x00, f
done: bra done
